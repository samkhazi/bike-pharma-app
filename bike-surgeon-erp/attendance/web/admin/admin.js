/* Bike Surgeon attendance: admin panel. Owner/admin/HR see everything; managers see only their team and no money. */
'use strict';
// Sam 30 Nov: the attendance opens on panel.bikesurgeon.online/attendance. The old address goes there once the server update
// has checked the new one (the update then writes moved.json next to this app).
if (/^billing\./.test(location.hostname)) fetch('/attendance/moved.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null))
  .then(m => { if (m && /^https:\/\/[a-z0-9.-]+$/.test(m.to || '')) location.replace(m.to + location.pathname + location.search + location.hash); })
  .catch(() => {});
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const A = { me: null, page: 'today', cache: {} };
const API = '../api/admin.php';

async function api(a, data = {}) {
  let res;
  try { res = await fetch(API + '?a=' + a, { method: 'POST', credentials: 'same-origin', headers: { 'X-App': 'bs-att', 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); }
  catch (e) { throw new Error('No internet'); }
  let j; try { j = await res.json(); } catch (e) { j = { ok: false, message: 'Server error (' + res.status + ')' }; }
  if (j.login) { A.me = null; draw(); }
  if (!j.ok) throw new Error(j.message || 'Error');
  return j;
}
function toast(m, err) { const t = $('#toast'); t.textContent = m; t.className = err ? 'err' : ''; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, err ? 6000 : 3500); }
function modal(html, wide) { const m = $('#modal'); m.innerHTML = '<div class="box' + (wide ? ' wide' : '') + '">' + html + '</div>'; m.hidden = false; m.onclick = e => { if (e.target === m) closeModal(); }; return m; }
function closeModal() { const m = $('#modal'); m.hidden = true; m.innerHTML = ''; }
async function act(btn, fn) { if (btn) btn.disabled = true; try { await fn(); } catch (e) { toast(e.message, true); } finally { if (btn) btn.disabled = false; } }
function formData(f) { const o = {}; new FormData(f).forEach((v, k) => o[k] = v); $$('input[type=checkbox]', f).forEach(c => o[c.name] = c.checked ? 1 : 0); return o; }

const pad = n => String(n).padStart(2, '0');
const t12 = t => { if (!t) return '—'; let [h, m] = String(t).split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + pad(m) + ' ' + ap; };
const hm = t => t ? String(t).slice(0, 5) : '';
const dL = d => d ? new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : '';
const mL = m => new Date(m + '-01T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const rs = n => n === null || n === undefined ? '—' : 'Rs ' + Math.round(n).toLocaleString('en-IN');
const thisMonth = () => A.me.today.slice(0, 7);
const DAYS = ['', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const KCHIP = { ok: 'g', late: 'o', absent: 'r', leave: 'b', off: 'b', wait: '', present: 'g', half_day: 'o', week_off: 'b', week_off_worked: 'g', week_off_half: 'o' };
const REQ = { leave: 'Leave', early_exit: 'Early exit', missed_punch: 'Missed punch', new_phone: 'New phone' };
function table(head, rows, opt = {}) {
  return '<div class="tw"><table><thead><tr>' + head.map(h => '<th' + (h.n ? ' class="n"' : '') + '>' + esc(h.t ?? h) + '</th>').join('') + '</tr></thead><tbody>' +
    (rows.length ? rows.join('') : '<tr><td colspan="' + head.length + '" class="mut">' + (opt.empty || 'Nothing here') + '</td></tr>') + '</tbody></table></div>';
}
function monthPicker(id, val) { return '<input type="month" id="' + id + '" value="' + val + '" max="' + thisMonth() + '">'; }
function exportUrl(kind, p = {}) { return API + '?a=export&kind=' + kind + '&' + new URLSearchParams(p).toString(); }

/* ---------- the Atlas look (Sam 3 Dec 18:17 IST "OK ATLAS DO IT"; Figma "Attendance Atlas look (3 Dec)") ---------- */
// 24px line icons: the menu (same keys as the pages) and the buttons
const ICP = {
  today: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
  staff: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .7 3.2 2.5 3.5 5.2"/>',
  weekoff: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  requests: '<path d="M3.5 13.5 6 5.5A2 2 0 0 1 7.9 4h8.2A2 2 0 0 1 18 5.5l2.5 8"/><path d="M3.5 13.5V18a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-4.5h-5l-1.5 2.5h-4l-1.5-2.5z"/>',
  attendance: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M9 3.5h6v3H9zM8.5 11h7M8.5 14.5h7M8.5 18h4"/>',
  fines: '<path d="M6 3.5h12v17l-2.5-1.6-2 1.6-1.5-1.6-1.5 1.6-2-1.6L6 20.5z"/><path d="M9 8h6M9 11.5h6M9 15h3"/>',
  salary: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18M7 3.5h10"/><circle cx="16.5" cy="15" r="1.2"/>',
  incentives: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H4.5v1.5A3 3 0 0 0 8 10.5M16 6h3.5v1.5a3 3 0 0 1-3.5 3M12 13v4M8.5 20.5h7M10 17h4"/>',
  reports: '<path d="M4 20.5h16M7 17v-5M12 17V7M17 17v-8"/>',
  security: '<path d="M12 3.5 5 6v5.5c0 4.4 3 7.6 7 9 4-1.4 7-4.6 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  org: '<rect x="9" y="3" width="6" height="5" rx="1.5"/><rect x="3" y="16" width="6" height="5" rx="1.5"/><rect x="15" y="16" width="6" height="5" rx="1.5"/><path d="M12 8v4M6 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2"/>',
  admins: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5M18.5 4.5 21 7"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9M4 12h5M13 12h7"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/><circle cx="11" cy="12" r="2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  logout: '<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4"/><path d="m15 8 4 4-4 4M9 12h10"/>',
  login: '<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="m10 8 4 4-4 4M4 12h10"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
  print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
  send: '<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5-7.5-4z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  xcircle: '<circle cx="12" cy="12" r="8.5"/><path d="m9 9 6 6M15 9l-6 6"/>',
  coffee: '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M12 3.5v2.5"/>',
  alert: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.3"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8.5-8.5M16 7l2.5 2.5"/>'
};
const ic = (n, c) => '<svg class="i' + (c ? ' ' + c : '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (ICP[n] || '') + '</svg>';

/* ---------- menu ---------- */
function menu() {
  const me = A.me.admin, l = [['today', 'Today'], ['staff', 'Staff'], ['weekoff', 'Week off & shifts'], ['requests', 'Requests'], ['attendance', 'Attendance'], ['fines', 'Fines']];
  if (me.money) l.push(['salary', 'Salary']);
  if (me.full) l.push(['incentives', 'Incentives']);   // Sam 8 Dec 10:37 PM IST: the managers do not see the incentives
  if (me.full) l.push(['reports', 'Reports']);
  l.push(['security', 'GPS & security'], ['org', 'Org chart']);
  if (me.boss) l.push(['admins', 'Admin users'], ['settings', 'Settings']);
  return l;
}
const DOCK = [['today', 'Today'], ['staff', 'Staff'], ['requests', 'Requests'], ['org', 'Org chart']];   // the phone's bottom bar (+ More)
const PAGES = {};
const nbadge = k => k === 'requests' && A.waiting ? '<em class="nbadge">' + A.waiting + '</em>' : '';
function draw() {
  const root = $('#root');
  popClose(); sheetClose();
  if (!A.me) return drawLogin(root);
  const items = menu(), me = A.me.admin;
  if (!items.some(i => i[0] === A.page)) A.page = 'today';
  const dock = DOCK.filter(([k]) => items.some(i => i[0] === k));
  root.innerHTML = '<div class="shell">' +
    '<header class="tb"><div class="tb-b"><span class="bs">BS</span><span><b>BIKE SURGEON</b><small>Attendance</small></span></div>' +
    '<div class="tb-s"><i class="orb"></i><input id="gq" placeholder="Search staff, a date or a page…" autocomplete="off" aria-label="Search staff, a date or a page">' + ic('search') + '<div class="gq-r" id="gqr" hidden></div></div>' +
    '<div class="tb-r"><button class="rb" id="thm" title="Dark or light look">' + ic(A.dark ? 'sun' : 'moon') + '</button>' +
    '<button class="rb" id="bell" title="Requests waiting">' + ic('bell') + (A.waiting ? '<s></s>' : '') + '</button>' +
    '<button class="tb-u" id="um"><span class="pf">' + esc(String(me.name || '?').trim().charAt(0).toUpperCase()) + '</span><span><b>' + esc(me.name) + '</b><small>' + esc(me.role_label) + '</small></span></button></div></header>' +
    // inside the panel (A.emb): the panel's own menu shows these pages (front-door shell.js reads this hidden menu as it reads
    // a panel's: aside.side nav.navg, .nav buttons, a label span and a .badge), so the page has no menu or top bar of its own
    (A.emb ? '<aside class="side" id="side"><nav class="navg">' + items.map(([k, l]) => '<button class="nav' + (A.page === k ? ' on' : '') + '" data-p="' + k + '">' + ic(k) + '<span>' + l + '</span>' +
      (k === 'requests' && A.waiting ? '<span class="badge blink">' + A.waiting + '</span>' : '') + '</button>').join('') + '</nav></aside>' :
    '<aside id="side"><small class="nav-h">ATTENDANCE</small><nav>' +
    items.map(([k, l]) => '<button class="m' + (A.page === k ? ' on' : '') + '" data-p="' + k + '">' + ic(k) + '<span>' + l + '</span>' + nbadge(k) + '</button>').join('') + '</nav>' +
    // opened from the panel's menu (Sam 8 Dec 9:37 PM IST): the panel's own sign-in, so no logout and no password of its own here
    (me.gate ? '' : '<div class="me"><span class="pf">' + esc(String(me.name || '?').trim().charAt(0).toUpperCase()) + '</span><button id="mypw"><b>' + esc(me.name) + '</b><small>My password</small></button>' +
    '<button class="rb sm" id="out" title="Logout">' + ic('logout') + '</button></div>') + '</aside>') +
    '<main><div id="page"></div></main>' +
    '<nav class="dock">' + dock.map(([k, l]) => '<button class="' + (A.page === k ? 'on' : '') + '" data-p="' + k + '"><span class="di">' + ic(k) + '</span><span>' + l + '</span>' + nbadge(k) + '</button>').join('') +
    '<button id="more" class="' + (dock.some(([k]) => k === A.page) ? '' : 'on') + '"><span class="di">' + ic('more') + '</span><span>More</span></button></nav></div>';
  $$('[data-p]', root).forEach(b => b.onclick = () => go(b.dataset.p));
  $('#more').onclick = moreSheet;
  $('#thm').onclick = () => setTheme(!A.dark);
  $('#bell').onclick = () => go('requests');
  $('#um').onclick = e => { e.stopPropagation(); userMenu(e.currentTarget); };
  if (!me.gate) { $('#out').onclick = logout; $('#mypw').onclick = myPassword; }
  gqBind($('#gq'), $('#gqr'));
  clearInterval(A.tdT);   // Today starts its refresh again
  const pg = $('#page');
  pg.innerHTML = '<p class="mut">Loading…</p>';
  PAGES[A.page](pg, A.arg || {}).catch(e => pg.innerHTML = '<div class="alert">' + esc(e.message) + '</div>');
}
function go(p, arg) { A.page = p; A.arg = arg; try { history.replaceState(null, '', '#' + p); } catch (e) {} draw(); window.scrollTo(0, 0); }
function pageTop(title, sub, acts = '') { return '<div class="top"><div><h1>' + esc(title) + '</h1>' + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="acts">' + acts + '</div></div>'; }
async function logout() { popClose(); sheetClose(); try { await api('logout'); } catch (e) {} A.me = null; draw(); }
/** The requests count on the menu, the bottom bar and the bell. */
function navBadge() {
  const w = A.waiting || 0;
  $$('button.nav[data-p=requests]').forEach(b => { let e = $('.badge', b); if (!w) { if (e) e.remove(); return; } if (!e) { e = document.createElement('span'); e.className = 'badge blink'; b.appendChild(e); } e.textContent = w; });
  $$('[data-p=requests]:not(.nav)').forEach(b => { let e = $('.nbadge', b); if (!w) { if (e) e.remove(); return; } if (!e) { e = document.createElement('em'); e.className = 'nbadge'; b.appendChild(e); } e.textContent = w; });
  const bell = $('#bell');
  if (bell) { const s = $('s', bell); if (w && !s) bell.insertAdjacentHTML('beforeend', '<s></s>'); if (!w && s) s.remove(); bell.title = w ? w + ' requests waiting' : 'Requests'; }
}
/** Dark or light look, kept in this browser. */
function setTheme(dark) {
  A.dark = !!dark;
  document.documentElement.dataset.theme = A.dark ? 'dark' : 'light';
  try { localStorage.setItem('bsatt-theme', A.dark ? 'dark' : 'light'); } catch (e) {}
  const m = $('meta[name=theme-color]'); if (m) m.content = A.dark ? '#14110E' : '#F5F0E7';
  const b = $('#thm'); if (b) b.innerHTML = ic(A.dark ? 'sun' : 'moon');
}
/* the small menus: the name at the top right, and More on the phone */
function userMenu(el) {
  if ($('#pop')) return popClose();
  const r = el.getBoundingClientRect(), m = document.createElement('div');
  m.className = 'pop'; m.id = 'pop';
  const gate = !!(A.me && A.me.admin && A.me.admin.gate);
  m.innerHTML = (gate ? '' : '<button data-u="pw">' + ic('key') + 'My password</button>') + '<button data-u="th">' + ic(A.dark ? 'sun' : 'moon') + (A.dark ? 'Light look' : 'Dark look') + '</button>' + (gate ? '' : '<button data-u="out">' + ic('logout') + 'Logout</button>');
  m.style.top = Math.round(r.bottom + 8) + 'px'; m.style.right = Math.max(8, Math.round(innerWidth - r.right)) + 'px';
  document.body.appendChild(m);
  m.onclick = e => { const b = e.target.closest('[data-u]'); if (!b) return; popClose(); ({ pw: myPassword, th: () => setTheme(!A.dark), out: logout })[b.dataset.u](); };
  setTimeout(() => document.addEventListener('click', popOut), 0);
}
function popOut(e) { if (!e.target.closest('#pop')) popClose(); }
function popClose() { const p = $('#pop'); if (p) p.remove(); document.removeEventListener('click', popOut); }
function moreSheet() {
  sheetClose();
  const s = document.createElement('div');
  s.className = 'msheet'; s.id = 'msheet';
  s.innerHTML = '<div class="msh"><div class="msh-g"></div><div class="tb-s"><i class="orb"></i><input id="gq2" placeholder="Search staff, a date or a page…" autocomplete="off" aria-label="Search">' + ic('search') + '<div class="gq-r" id="gqr2" hidden></div></div>' +
    '<div class="msh-l">' + menu().map(([k, l]) => '<button data-p="' + k + '" class="' + (A.page === k ? 'on' : '') + '">' + ic(k) + '<span>' + l + '</span>' + nbadge(k) + '</button>').join('') + '</div>' +
    '<div class="msh-f">' + (A.me.admin.gate ? '' : '<button class="btn" data-u="pw">' + ic('key') + 'My password</button>') + '<button class="btn" data-u="th">' + ic(A.dark ? 'sun' : 'moon') + (A.dark ? 'Light look' : 'Dark look') + '</button>' + (A.me.admin.gate ? '' : '<button class="btn" data-u="out">' + ic('logout') + 'Logout</button>') + '</div></div>';
  document.body.appendChild(s);
  s.onclick = e => {
    if (e.target === s) return sheetClose();
    const p = e.target.closest('[data-p]'); if (p) { sheetClose(); return go(p.dataset.p); }
    const u = e.target.closest('[data-u]'); if (u) { sheetClose(); ({ pw: myPassword, th: () => setTheme(!A.dark), out: logout })[u.dataset.u](); }
  };
  gqBind($('#gq2'), $('#gqr2'));
}
function sheetClose() { const s = $('#msheet'); if (s) s.remove(); }

/* the search at the top: a page, a staff member (their attendance) or a date (that day) */
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const dayAdd = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const ymd = (y, mo, d) => { const x = new Date(y, mo - 1, d, 12); return x.getFullYear() === y && x.getMonth() === mo - 1 && x.getDate() === d ? y + '-' + pad(mo) + '-' + pad(d) : null; };
function gqDate(q) {
  const T = A.me.today, y0 = +T.slice(0, 4);
  q = q.trim().toLowerCase().replace(/,/g, ' ').replace(/\s+/g, ' ');
  if (q === 'today') return T;
  if (q === 'yesterday') return dayAdd(T, -1);
  let m, d = null, yearGiven = false;
  if ((m = q.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { d = ymd(+m[1], +m[2], +m[3]); yearGiven = true; }
  else if ((m = q.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/))) { yearGiven = !!m[3]; d = ymd(m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : y0, +m[2], +m[1]); }
  else if ((m = q.match(/^(\d{1,2}) ?([a-z]{3,})\.?(?: (\d{4}))?$/)) && MON.indexOf(m[2].slice(0, 3)) >= 0) { yearGiven = !!m[3]; d = ymd(m[3] ? +m[3] : y0, MON.indexOf(m[2].slice(0, 3)) + 1, +m[1]); }
  else if ((m = q.match(/^([a-z]{3,})\.? ?(\d{1,2})(?: (\d{4}))?$/)) && MON.indexOf(m[1].slice(0, 3)) >= 0) { yearGiven = !!m[3]; d = ymd(m[3] ? +m[3] : y0, MON.indexOf(m[1].slice(0, 3)) + 1, +m[2]); }
  if (d && d > T && !yearGiven) d = ymd(+d.slice(0, 4) - 1, +d.slice(5, 7), +d.slice(8, 10));   // "28 dec" in early December = last year
  return d && d <= T ? d : null;
}
async function gqStaff() {
  if (!A.gqStaff) { try { A.gqStaff = (await api('staff', {})).rows || []; } catch (e) { A.gqStaff = []; } }
  return A.gqStaff;
}
function gqBind(inp, box) {
  if (!inp) return;
  const close = () => { box.hidden = true; box.innerHTML = ''; };
  const pick = i => { const r = (box._r || [])[i]; if (!r) return; inp.value = ''; close(); sheetClose(); r.go(); };
  const run = async () => {
    const q = inp.value.trim(), ql = q.toLowerCase();
    if (!q) return close();
    const out = [], d = gqDate(q);
    if (d) out.push({ ic: 'cal', t: 'Open the day', s: dL(d), go: () => go('today', { date: d }) });
    menu().filter(([, l]) => l.toLowerCase().includes(ql)).slice(0, 4).forEach(([k, l]) => out.push({ ic: k, t: l, s: 'Page', go: () => go(k) }));
    const st = await gqStaff();
    if (inp.value.trim() !== q) return;
    st.filter(x => String(x.name).toLowerCase().includes(ql)).slice(0, 6).forEach(x => out.push({ ini: initials(x.name), t: x.name, s: (x.job_role || x.dept_label || '') + ' · see attendance',
      go: () => go('attendance', { user_id: x.id, from: A.me.today.slice(0, 8) + '01', to: A.me.today }) }));
    box._r = out; box._i = 0;
    box.innerHTML = out.length ? out.map((r, i) => '<button type="button" data-i="' + i + '" class="' + (i ? '' : 'on') + '">' + (r.ini ? '<span class="gav">' + esc(r.ini) + '</span>' : '<span class="gic">' + ic(r.ic) + '</span>') +
      '<span><b>' + esc(r.t) + '</b><small>' + esc(r.s) + '</small></span></button>').join('') : '<p class="mut">Nothing found. Try a name, a page or a date like 2 Dec.</p>';
    box.hidden = false;
  };
  inp.oninput = () => { clearTimeout(inp._t); inp._t = setTimeout(run, 120); };
  inp.onfocus = () => { gqStaff(); if (inp.value.trim()) run(); };
  inp.onkeydown = e => {
    const n = (box._r || []).length;
    if (e.key === 'Escape') { inp.value = ''; close(); inp.blur(); return; }
    if (box.hidden || !n) { if (e.key === 'Enter') run(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); box._i = (box._i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; $$('button', box).forEach((b, i) => b.classList.toggle('on', i === box._i)); }
    if (e.key === 'Enter') { e.preventDefault(); pick(box._i || 0); }
  };
  inp.onblur = () => setTimeout(close, 180);
  box.onmousedown = e => e.preventDefault();
  box.onclick = e => { const b = e.target.closest('[data-i]'); if (b) pick(+b.dataset.i); };
}

function drawLogin(root) {
  root.innerHTML = '<div class="login"><div class="lg-c"><div class="lg-logo"><img src="../logo.svg" alt="Bike Surgeon"></div><h1>Attendance admin</h1><p class="mut">Bike Surgeon · owner, HR and managers</p>' +
    '<form id="lf"><label>Mobile or email</label><input name="login" autocomplete="username" required><label>Password</label><input name="password" type="password" autocomplete="current-password" required>' +
    '<button class="btn y">Login</button></form></div></div>';
  $('#lf').onsubmit = e => { e.preventDefault(); act($('button', e.target), async () => { await api('login', formData(e.target)); await boot(); }); };
}
function myPassword() {
  modal('<h2>My password</h2><form id="pf" class="form"><div class="full"><label>Old password</label><input type="password" name="old" required></div><div class="full"><label>New password (8+ letters)</label><input type="password" name="new" minlength="8" required></div>' +
    '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Change</button></div></form>');
  $('#pf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const r = await api('my_password', formData(e.target)); closeModal(); toast(r.message); }); };
}

/* ---------- Today (the Atlas page: tiles, arrivals, teams, live entries, needs a look; updates by itself) ---------- */
const TEAM_OF = { mechanic: 'workshop', service_advisor: 'workshop', washing: 'workshop', bs_pharma_warriors: 'pharma', motor_lab: 'motolab' };
const teamOf = x => TEAM_OF[x.dept] || 'office';
const tmin = t => { if (!t) return null; const p = String(t).split(':'); return +p[0] * 60 + +p[1]; };
const mhm = m => ocT(pad(Math.floor(m / 60)) + ':' + pad(m % 60));   // 9:45, but 1:30 PM
const TDCH = { ok: 'g', late: 'o', absent: 'r', leave: 'b', off: 'b', wait: '' };
const NEED = { check: ['pin', 'a', 'Entries to check'], exit: ['logout', 'o', 'No exit marked'], req: ['requests', 'b', 'Requests waiting'], setup: ['settings', '', 'Setup to finish'], gps: ['security', 'r', 'Blocked or doubtful tries'] };
PAGES.today = async (pg, arg) => {
  const d = arg.date || A.me.today;
  const r = await api('today', { date: d });
  A.waiting = r.waiting; navBadge();
  const keep = A.td && A.td.d === d;
  A.td = { r, d, f: keep ? A.td.f : '', team: keep ? A.td.team : '', q: '' };
  const isToday = d === A.me.today, me = A.me.admin;
  const long = new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const teams = ['workshop', 'pharma', 'motolab', 'office'].filter(k => r.list.some(x => teamOf(x) === k));
  pg.innerHTML = pageTop(isToday ? 'Today' : dL(d), esc(long) + ' · ' + r.counts.total + ' staff' + (isToday ? ' · updates by itself' : ''),
    '<div class="seg" id="tdr"><button class="on">' + (isToday ? 'Today' : 'Day') + '</button><button data-r="week">Week</button><button data-r="month">Month</button></div>' +
    '<label class="datep" title="Pick a day">' + ic('cal') + '<input type="date" id="dd" value="' + d + '" max="' + A.me.today + '"></label>' +
    '<a class="btn" title="Export (Excel)" href="' + exportUrl('attendance', { from: d, to: d }) + '">' + ic('download') + '<span class="bl">Export</span></a>' +
    (me.full ? '<button class="btn y" id="send" title="Send report">' + ic('send') + '<span class="bl">Send report</span></button>' : '')) +
    '<div class="tdt" id="tdt"></div><div class="tdg">' +
    '<section class="pn tda"><div class="pnh"><div><h3>Arrivals ' + (isToday ? 'today' : 'that day') + '</h3><small id="tdas"></small></div><div class="lgd"><span><u></u>On time</span><span><u class="l"></u>Late</span></div></div><div id="tdc"></div></section>' +
    '<section class="pn tdm"><div class="pnh"><div><h3>Teams in ' + (isToday ? 'today' : 'that day') + '</h3><small>In / staff in the team · tap a team to see it</small></div></div><div id="tdteam"></div></section>' +
    '<section class="pn tdl"><div class="pnh"><div><h3>' + (isToday ? 'Live entries' : 'Entries') + '</h3><small>Newest first · tap a row for the month</small></div>' +
    '<div class="pnf"><label class="qx">' + ic('search') + '<input id="tdq" placeholder="Search a name" autocomplete="off"></label>' +
    (teams.length > 1 ? '<select id="tdtm"><option value="">All teams</option>' + teams.map(k => '<option value="' + k + '"' + (A.td.team === k ? ' selected' : '') + '>' + OCT[k][0] + '</option>').join('') + '</select>' : '') + '</div></div><div id="tdlist"></div></section>' +
    '<section class="pn tdn"><div class="pnh"><div><h3>Needs a look</h3><small id="tdns"></small></div></div><div id="tdneed"></div></section></div>';
  $('#tdr').onclick = e => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const T = A.me.today;
    go('attendance', b.dataset.r === 'week' ? { from: dayAdd(T, -((new Date(T + 'T12:00:00').getDay() + 6) % 7)), to: T } : { from: T.slice(0, 8) + '01', to: T });
  };
  $('#dd').onchange = e => { if (e.target.value) go('today', { date: e.target.value }); };
  if ($('#send')) $('#send').onclick = e => act(e.currentTarget, async () => toast((await api('send_report', { kind: 'daily', date: d })).message));
  $('#tdq').oninput = e => { A.td.q = e.target.value; tdList(); };
  if ($('#tdtm')) $('#tdtm').onchange = e => { A.td.team = e.target.value; tdTeams(); tdList(); };
  $('#tdt').onclick = e => {
    const t = e.target.closest('[data-tf]'); if (!t) return;
    if (t.dataset.tf === 'req') return go('requests');
    A.td.f = A.td.f === t.dataset.tf ? '' : t.dataset.tf;
    $$('[data-tf]').forEach(x => x.classList.toggle('sel', x.dataset.tf === A.td.f));
    tdList();
  };
  if (!A.tdMq) { A.tdMq = matchMedia(OCPHONE); A.tdMq.addEventListener('change', () => { if (A.page === 'today' && A.td && $('#tdlist')) tdList(); }); }
  tdFill(true);
  tdAuto();
};
function tdFill(first) { tdTiles(first); tdChart(); tdTeams(); tdList(); tdNeed(); }
function tdAuto() {
  clearInterval(A.tdT);
  if (A.td.d !== A.me.today) return;
  A.tdT = setInterval(async () => {
    if (A.page !== 'today' || !A.td || A.td.d !== A.me.today || !$('#tdt')) return clearInterval(A.tdT);
    if (document.hidden || !$('#modal').hidden || $('#pop') || $('#msheet') || document.activeElement === $('#tdq')) return;
    try {
      const r = await api('today', { date: A.td.d });
      if (A.page !== 'today' || !$('#tdt')) return;
      A.td.r = r; A.waiting = r.waiting; navBadge(); tdFill(false);
    } catch (e) { /* the next minute tries again */ }
  }, 60000);
}
function countUp(root) {
  const els = $$('[data-n]', root);
  const end = () => els.forEach(e => { e.textContent = e.dataset.n; });
  if (!els.length) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return end();
  const t0 = performance.now(), D = 700;
  const step = t => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3); els.forEach(x => { x.textContent = Math.round(e * +x.dataset.n); }); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  setTimeout(end, D + 400);
}
function tdTiles(first) {
  const { r, d } = A.td, c = r.counts, p = r.prev || {}, isToday = d === A.me.today;
  const than = isToday ? 'yesterday' : 'the day before';
  const delta = k => { const v = (c[k] || 0) - (p[k] || 0); return v ? '<em class="' + (v > 0 ? 'bad' : 'good') + '">' + (v > 0 ? '+' : '−') + Math.abs(v) + '</em> than ' + than : 'same as ' + than; };
  const pct = c.total ? Math.round(100 * (c.present || 0) / c.total) : 0;
  const wk = Object.entries(r.waiting_kinds || {}).map(([k, n]) => n + ' ' + (REQ[k] || k).toLowerCase()).join(', ');
  const T = [['present', isToday ? 'In today' : 'In', 'login', c.present, '<em>' + pct + '%</em> of ' + c.total + ' staff' + (c.not_yet ? ' · ' + c.not_yet + ' not yet' : ''), 'hero'],
    ['late', 'Late', 'clock', c.late, delta('late')], ['absent', 'Absent', 'xcircle', c.absent, delta('absent')],
    ['off', 'Week off · leave', 'coffee', (c.week_off || 0) + (c.leave || 0), (c.week_off || 0) + ' week off, ' + (c.leave || 0) + ' leave'],
    ['req', 'Waiting<span class="tl"> approval</span>', 'requests', r.waiting, wk || 'nothing waiting']];
  $('#tdt').innerHTML = T.map(([k, l, i, n, s, cl]) => '<button class="tt' + (cl ? ' ' + cl : '') + (A.td.f === k ? ' sel' : '') + '" data-tf="' + k + '"><span class="tth">' + l + '<i>' + ic(i) + '</i></span>' +
    '<b data-n="' + (n || 0) + '">' + (first ? 0 : n || 0) + '</b><small>' + s + '</small></button>').join('');
  if (first) countUp($('#tdt'));
}
function tdChart() {
  const { r, d } = A.td, isToday = d === A.me.today, box = $('#tdc');
  const ins = r.list.filter(x => x.entry).map(x => ({ m: tmin(x.entry), late: x.kind === 'late' }));
  if (!ins.length) {
    $('#tdas').textContent = isToday ? 'Nobody is in yet' : 'No entries that day';
    box.innerHTML = '<div class="tde">' + ic('clock') + '<span>' + (isToday ? 'The bars fill as staff come in.' : 'Nothing to show.') + '</span></div>';
    return;
  }
  const cnt = {};
  r.list.forEach(x => { if (x.shift_start) cnt[x.shift_start] = (cnt[x.shift_start] || 0) + 1; });
  const top1 = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0], sm = top1 ? tmin(top1[0]) : null;
  let lo = Math.min(...ins.map(x => x.m)), hi = Math.max(...ins.map(x => x.m));
  if (sm !== null) { lo = Math.min(lo, sm - 15); hi = Math.max(hi, sm); }
  let B = 15;
  while (Math.floor(hi / B) - Math.floor(lo / B) + 1 > 14 && B < 120) B *= 2;
  const b0 = Math.floor(lo / B) * B, n = Math.floor(hi / B) - Math.floor(lo / B) + 1;
  const bars = Array.from({ length: n }, (_, i) => ({ t: b0 + i * B, on: 0, late: 0 }));
  ins.forEach(x => { const b = bars[Math.floor((x.m - b0) / B)]; if (b) b[x.late ? 'late' : 'on']++; });
  const tot = b => b.on + b.late, most = Math.max(...bars.map(tot));
  const step = [1, 2, 4, 5, 10, 20, 25, 50, 100].find(s => most / s <= 4) || 100, ymax = Math.max(step, Math.ceil(most / step) * step);
  const peak = bars.reduce((a, b) => (tot(b) > tot(a) ? b : a));
  $('#tdas').textContent = 'Every ' + (B < 60 ? B + ' minutes' : B / 60 + (B > 60 ? ' hours' : ' hour')) + ' · peak ' + mhm(peak.t) + ' with ' + tot(peak) + (tot(peak) === 1 ? ' person' : ' people');
  const ticks = []; for (let v = 0; v <= ymax; v += step) ticks.push(v);
  box.innerHTML = '<div class="ch' + (n > 8 ? ' many' : '') + '"><div class="ch-p">' +
    ticks.map(v => '<i class="ch-g" style="bottom:' + (100 * v / ymax) + '%"><span>' + v + '</span></i>').join('') +
    (sm !== null ? '<i class="ch-s' + ((sm - b0) / (n * B) > 0.55 ? ' lft' : '') + '" style="left:' + (100 * (sm - b0) / (n * B)).toFixed(2) + '%"><span>Most shifts start ' + mhm(sm) + '</span></i>' : '') +
    '<div class="ch-bs">' + bars.map((b, i) => '<div class="ch-b" tabindex="0" data-i="' + i + '" aria-label="' + mhm(b.t) + ': ' + tot(b) + ' in, ' + b.late + ' late">' + (b === peak ? '<em>' + tot(b) + '</em>' : '') +
      (tot(b) ? '<div class="ch-st" style="height:' + (100 * tot(b) / ymax).toFixed(2) + '%">' + (b.late ? '<u class="l" style="flex:' + b.late + '"></u>' : '') + (b.on ? '<u style="flex:' + b.on + '"></u>' : '') + '</div>' : '') + '</div>').join('') +
    '</div></div><div class="ch-x">' + bars.map(b => '<span>' + mhm(b.t) + '</span>').join('') + '</div><div class="ch-tip" id="chtip" hidden></div></div>';
  const tip = $('#chtip'), wrap = $('.ch', box);
  $$('.ch-b', box).forEach(el => {
    const b = bars[+el.dataset.i];
    const show = () => {
      tip.innerHTML = '<b>' + mhm(b.t) + ' – ' + mhm(b.t + B) + '</b>' + tot(b) + (tot(b) === 1 ? ' person' : ' people') + ' came in<br><u></u>' + b.on + ' on time · <u class="l"></u>' + b.late + ' late';
      tip.hidden = false;
      const pr = wrap.getBoundingClientRect(), er = el.getBoundingClientRect();
      tip.style.left = Math.round(Math.min(pr.width - tip.offsetWidth, Math.max(0, er.left - pr.left + er.width / 2 - tip.offsetWidth / 2))) + 'px';
    };
    el.onmouseenter = show; el.onfocus = show; el.onclick = show;
    el.onmouseleave = () => { tip.hidden = true; }; el.onblur = () => { tip.hidden = true; };
  });
}
function tdTeams() {
  const t = {};
  A.td.r.list.forEach(x => { const k = teamOf(x); t[k] = t[k] || { n: 0, in: 0 }; t[k].n++; if (x.entry) t[k].in++; });
  const el = $('#tdteam');
  el.innerHTML = ['workshop', 'pharma', 'motolab', 'office'].filter(k => t[k]).map(k => {
    const o = OCT[k], v = t[k], pc = Math.round(100 * v.in / v.n);
    return '<button class="tmr' + (A.td.team === k ? ' sel' : '') + '" data-tm="' + k + '" style="--c:' + o[1] + '"><span><u></u>' + o[0] + '</span><b>' + v.in + ' / ' + v.n + '</b><small>' + pc + '%</small><i><s style="width:' + pc + '%"></s></i></button>';
  }).join('') || '<p class="mut">No staff.</p>';
  el.onclick = e => {
    const b = e.target.closest('[data-tm]'); if (!b) return;
    A.td.team = A.td.team === b.dataset.tm ? '' : b.dataset.tm;
    if ($('#tdtm')) $('#tdtm').value = A.td.team;
    tdTeams(); tdList();
  };
}
function tdRows() {
  const { r, f, team } = A.td, q = (A.td.q || '').trim().toLowerCase();
  const ord = { ok: 0, late: 0, wait: 1, absent: 2, leave: 3, off: 4 };
  return r.list.filter(x => (!team || teamOf(x) === team) && (!q || String(x.name).toLowerCase().includes(q)) &&
      (!f || (f === 'present' ? !!x.entry : f === 'off' ? (x.kind === 'off' || x.kind === 'leave') : x.kind === f)))
    .sort((a, b) => a.entry && b.entry ? (a.entry < b.entry ? 1 : a.entry > b.entry ? -1 : 0) : a.entry ? -1 : b.entry ? 1 : (ord[a.kind] - ord[b.kind]) || String(a.name).localeCompare(String(b.name)));
}
const tdChip = x => x.needs_check ? '<span class="chip a" title="' + esc(x.status) + '">Check</span>' : '<span class="chip ' + (TDCH[x.kind] || '') + '">' + esc(x.status === 'On time' ? 'In' : x.status) + '</span>';
function tdList() {
  const rows = tdRows(), d = A.td.d, el = $('#tdlist');
  const empty = A.td.q || A.td.f || A.td.team ? 'Nobody matches. Clear the search or the filter.' : 'No staff.';
  if (matchMedia(OCPHONE).matches) {
    el.innerHTML = rows.length ? rows.map(x => '<button class="tdr" data-u="' + x.user_id + '"><span class="gav">' + esc(initials(x.name)) + '</span><span><b>' + esc(x.name) + '</b><small>' +
      esc(OCT[teamOf(x)][0]) + ' · ' + (x.entry ? ocT(x.entry) + (x.exit ? ' – ' + ocT(x.exit) : '') : esc(x.shift)) + '</small></span>' + tdChip(x) + '</button>').join('') : '<p class="mut">' + empty + '</p>';
  } else {
    el.innerHTML = table(['Name', 'Team', 'Shift', 'In', 'Out', 'Place', 'Status'], rows.map(x => {
      const tm = OCT[teamOf(x)][0];
      return '<tr class="click" data-u="' + x.user_id + '"><td><span class="tnm"><span class="gav">' + esc(initials(x.name)) + '</span><b>' + esc(x.name) + '</b></span></td>' +
        '<td>' + esc(tm) + (x.department && x.department !== tm ? '<small class="mut">' + esc(x.department) + '</small>' : '') + '</td><td class="mut">' + esc(String(x.shift || '').replace(/ ?(AM|PM)/g, '').replace('–', ' – ')) + '</td>' +
        '<td class="tin' + (x.kind === 'late' ? ' o' : '') + '">' + (x.entry ? ocT(x.entry) : '—') + '</td>' +
        '<td>' + (x.exit ? ocT(x.exit) : '—') + (x.lunch_out ? '<small class="mut">lunch ' + ocT(x.lunch_out) + ' – ' + (x.lunch_in ? ocT(x.lunch_in) : '…') + '</small>' : '') + '</td>' +
        '<td' + (x.needs_check ? ' class="o bold"' : '') + '>' + esc(x.place || '—') + '</td><td>' + tdChip(x) + '</td></tr>';
    }), { empty });
  }
  el.onclick = e => { const t = e.target.closest('[data-u]'); if (t) go('attendance', { user_id: t.dataset.u, from: d.slice(0, 8) + '01', to: d }); };
}
function tdNeed() {
  const al = A.td.r.alerts || [];
  $('#tdns').textContent = al.length ? al.length + (al.length === 1 ? ' thing waits' : ' things wait') + ' for you' : 'All clear';
  $('#tdneed').innerHTML = al.length ? al.map((a, i) => {
    const n = NEED[a.kind] || ['alert', 'o', 'Look'];
    return '<button class="nd" data-a="' + i + '"><i class="ndi ' + n[1] + '">' + ic(n[0]) + '</i><span><b>' + n[2] + '</b><small>' + esc(a.text) + '</small></span>' + ic('chev') + '</button>';
  }).join('') : '<div class="tde">' + ic('check') + '<span>Nothing needs a look right now.</span></div>';
  $('#tdneed').onclick = e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = al[+b.dataset.a], T = A.me.today;
    if (a.go === 'attendance') go('attendance', { status: a.kind === 'exit' ? 'no_exit' : 'check', from: dayAdd(T, -7), to: a.kind === 'exit' ? dayAdd(T, -1) : T });
    else go(a.go);
  };
}

/* ---------- Staff ---------- */
PAGES.staff = async (pg, arg) => {
  const r = await api('staff', { all: arg.all ? 1 : 0 });
  A.cache.staff = r;
  const money = r.money, full = A.me.admin.full;
  const q = (arg.q || '').toLowerCase();
  const roleTxt = x => x.job_role ? x.job_role + (x.extra_roles && x.extra_roles.length ? ' + ' + x.extra_roles.join(', ') : '') : '';
  const rows = r.rows.filter(x => !q || (x.name + ' ' + x.mobile + ' ' + x.dept_label + ' ' + roleTxt(x)).toLowerCase().includes(q));
  pg.innerHTML = pageTop('Staff', r.rows.length + (arg.all ? ' staff (with inactive)' : ' active staff'), (full ? '<button class="btn y" id="add">+ New staff</button>' : '')) +
    '<div class="filters"><input id="q" placeholder="Search name, mobile, department" value="' + esc(arg.q || '') + '" style="min-width:260px"><label><input type="checkbox" id="all" ' + (arg.all ? 'checked' : '') + '> Show inactive</label></div>' +
    table(['Name', 'Department', 'Shift', 'Week off', 'Manager', 'Face', 'Phone'].concat(money ? [{ t: 'Salary', n: 1 }] : []).concat(['']), rows.map(x =>
      '<tr><td><div class="who">' + '<span class="pf">' + esc(x.name.trim().charAt(0).toUpperCase()) + (x.photo ? '<img loading="lazy" src="' + API + '?a=photo&user=' + x.id + '&v=' + x.photo + '" alt="" onerror="this.remove()">' : '') + '</span>' + '<div><b>' + esc(x.name) + '</b><div class="mut">' + (roleTxt(x) ? '<span class="rl">' + esc(roleTxt(x)) + '</span> · ' : '') + esc(x.mobile) + (x.status !== 'active' ? ' · <span class="r">inactive</span>' : '') + '</div></div></div></td><td>' + esc(x.dept_label) + '</td>' +
      '<td>' + (x.shift ? esc(x.shift) : '<span class="r">Not set</span>') + '</td><td>' + (x.week_off ? esc(x.week_off) : '<span class="o">Not set (Sunday)</span>') + '</td><td>' + esc(x.manager) + '</td>' +
      '<td>' + (x.face ? '<span class="chip g">✓ ' + x.face + '</span>' : x.face_open ? '<span class="chip y">Open</span>' : '<span class="chip r">No</span>') + '</td>' +
      '<td class="mut">' + esc(x.phone ? x.phone.slice(0, 28) : '—') + '</td>' + (money ? '<td class="n">' + (x.salary ? rs(x.salary) : '<span class="r">Not set</span>') + '</td>' : '') +
      '<td style="white-space:nowrap"><button class="btn s" data-e="' + x.id + '">' + (full ? 'Edit' : 'More') + '</button></td></tr>'));
  $('#q').oninput = e => { clearTimeout(A.qt); A.qt = setTimeout(() => go('staff', { ...arg, q: e.target.value }), 300); };
  $('#all').onchange = e => go('staff', { ...arg, all: e.target.checked });
  if ($('#add')) $('#add').onclick = () => staffForm(null);
  $$('[data-e]').forEach(b => b.onclick = () => staffForm(r.rows.find(x => x.id === +b.dataset.e)));
  if (arg.q !== undefined) { const i = $('#q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
};
function staffForm(x, after) {
  const r = A.cache.staff, me = A.me.admin, money = r.money, full = me.full;
  const back = after || (() => go('staff', A.arg));
  const opt = (list, val) => list.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(v) === String(val ?? '') ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
  const depts = Object.entries(A.me.depts);
  const tools = x ? '<div class="full" style="border-top:1px solid var(--line);padding-top:12px"><label>Quick actions</label><div class="acts">' +
    '<button type="button" class="btn s" id="pw">Reset password</button><button type="button" class="btn s" id="fo">Open face registration</button><button type="button" class="btn s" id="dr">Reset phone</button>' +
    '<button type="button" class="btn s" id="wo">Change week off</button><button type="button" class="btn s" id="seeAtt">See attendance</button></div></div>' : '';
  if (!full) {
    modal('<h2>' + esc(x.name) + '</h2><p class="mut">' + (x.job_role ? esc(x.job_role) + ' · ' : '') + esc(x.dept_label) + ' · ' + esc(x.shift || 'no shift') + ' · week off ' + esc(x.week_off || 'Sunday') + '</p><div class="form">' + tools + '</div><div class="mbtns"><button class="btn" onclick="closeModal()">Close</button></div>');
  } else {
    modal('<h2>' + (x ? 'Edit ' + esc(x.name) : 'New staff') + '</h2><form id="sf" class="form">' +
      '<div><label>Name</label><input name="name" value="' + esc(x?.name) + '" required></div><div><label>Mobile (login)</label><input name="mobile" value="' + esc(x?.mobile) + '" required inputmode="numeric"></div>' +
      (x ? '' : '<div class="full"><label>Password for the staff app (6+ letters)</label><input name="password" required minlength="6"><div class="hint">Face registration opens for 3 days automatically.</div></div>') +
      '<div><label>Department</label><select name="department">' + opt(depts, x?.department || 'mechanic') + '</select><div class="hint">Incentives and manager rights follow the department (same as now).</div></div>' +
      '<div><label>Shift</label><select name="shift_id"><option value="">— pick —</option>' + opt(r.shifts.map(s => [s.id, s.name + ' (lunch ' + s.lunch_minutes + ' min)']), x?.shift_id) + '</select><div class="hint">New shift times: Week off & shifts page</div></div>' +
      orgBlock(x, r) +
      '<div><label>Week off</label><select name="week_off_day"><option value="">' + (x?.week_off ? 'keep ' + x.week_off : 'Sunday (default)') + '</option>' + opt(DAYS.slice(1).map((d, i) => [i + 1, d]), '') + '</select></div>' +
      '<div><label>Week off change from</label><input type="date" name="week_off_from" value="' + (A.me.today > '2026-11-13' ? A.me.today : '2026-11-13') + '" min="2026-11-13"></div>' +
      '<div><label>Manager (approves requests)</label><select name="manager_admin_id"><option value="">By department</option>' + opt(r.admins.map(a => [a.id, a.name + ' · ' + (A.me.roles[a.role] || a.role)]), x?.manager_admin_id) + '</select></div>' +
      '<div><label>Email (optional)</label><input name="email" type="email" value="' + esc(x?.email) + '"></div>' +
      (money ? '<div><label>Monthly salary (Rs, 26 days)</label><input name="salary" inputmode="numeric" value="' + esc(x?.salary ?? '') + '"><div class="hint">Changes count from the 1st of this month</div></div>' +
        '<div><label>Free sick days a month</label><input name="sick_free" inputmode="numeric" value="' + esc(x?.sick_free ?? 2) + '"></div>' +
        '<div><label><input type="checkbox" name="pf_applicable" ' + (!x || x.pf_applicable ? 'checked' : '') + '> PF cut</label><input name="pf_amount" inputmode="numeric" value="' + esc(x?.pf_amount ?? 200) + '"></div>' : '') +
      (me.boss ? '<div><label>Incentive type</label><select name="incentive_scheme"><option value="">Automatic (by department)</option><option value="none"' + (x?.incentive_scheme === 'none' ? ' selected' : '') + '>No incentive</option>' +
        opt([['pharma_staff', 'Bike Pharma counter staff'], ['mechanic', 'Service mechanic'], ['advisor', 'Service advisor'], ['service_manager', 'Service manager'], ['pharma_manager', 'Bike Pharma manager'], ['motolab_manager', 'Moto Lab manager'], ['motolab_staff', 'Moto Lab sales executive']], x?.incentive_scheme) + '</select></div>' +
        '<div><label>Billing link (optional)</label><input name="billing_ref" placeholder="mechanic:12, adviser:3 or none" value="' + esc(x?.billing_ref) + '"><div class="hint">Empty = matched by phone or name. Easier: Incentives → Details → Billing link</div></div>' : '') +
      (x ? '<div><label>Status</label><select name="status">' + opt([['active', 'Active'], ['inactive', 'Inactive (left)']], x.status) + '</select></div>' : '') +
      tools + '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Save</button></div></form>', true);
    $('#sf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const d = formData(e.target); if (x) d.id = x.id; const res = await api('staff_save', d); closeModal(); toast(res.message); A.cache.staff = null; back(); }); };
    orgBlockBind(x);
  }
  if (!x) return;
  $('#pw').onclick = () => { closeModal(); modal('<h2>New password for ' + esc(x.name) + '</h2><form id="pf" class="form"><div class="full"><input name="password" minlength="6" required placeholder="6+ letters"></div><div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Change</button></div></form>');
    $('#pf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const res = await api('staff_password', { id: x.id, password: e.target.password.value }); closeModal(); toast(res.message); }); }; };
  $('#fo').onclick = e => act(e.target, async () => { toast((await api('face_open', { id: x.id })).message); closeModal(); back(); });
  $('#dr').onclick = e => act(e.target, async () => { toast((await api('device_reset', { id: x.id })).message); closeModal(); back(); });
  $('#wo').onclick = () => { closeModal(); weekOffForm(x.id, x.name); };
  $('#seeAtt').onclick = () => { closeModal(); go('attendance', { user_id: x.id }); };
}
/* Staff > Edit, the NEW block (Sam 3 Dec, Figma "Org chart (3 Dec)"): Role, Reports to and Extra roles place the person on the
 * org chart and show under the name. Department still decides incentives and manager rights. */
function orgBlock(x, r) {
  const roles = r.org_roles || [], o1 = (v, l, cur) => '<option value="' + esc(v) + '"' + (String(v) === String(cur ?? '') ? ' selected' : '') + '>' + esc(l) + '</option>';
  const jr = x?.job_role || '', to = x?.reports_to || '';
  const lab = a => a.name + ' · ' + (a.role === 'owner' ? 'Director' : (A.me.roles[a.role] || a.role));
  const logins = r.admins.filter(a => !(x && x.login === +a.id)), mgrs = logins.filter(a => a.role !== 'owner'), dirs = logins.filter(a => a.role === 'owner');
  const people = r.rows.filter(s => s.status === 'active' && (!x || s.id !== x.id) && !s.login);
  return '<div class="full nb"><div class="nbh"><span class="new">NEW</span><b>Role and Reports to place the person on the org chart</b></div><div class="nbg">' +
    '<div><label>Role</label><div class="rowf"><select name="job_role" id="jr">' + o1('', '— No role —', jr) + roles.concat(jr && !roles.includes(jr) ? [jr] : []).map(v => o1(v, v, jr)).join('') + '</select>' +
    '<button type="button" class="btn" id="nr">+ New role</button></div><div class="hint">Shows under the name on the chart and in the staff list.</div></div>' +
    '<div><label>Reports to</label><select name="reports_to">' + o1('', '— Manager of the department —', to) +
    (mgrs.length ? '<optgroup label="Managers and HR">' + mgrs.map(a => o1('a:' + a.id, lab(a), to)).join('') + '</optgroup>' : '') +
    (people.length ? '<optgroup label="Staff">' + people.map(s => o1('u:' + s.id, s.name + ' · ' + (s.job_role || s.dept_label), to)).join('') + '</optgroup>' : '') +
    (dirs.length ? '<optgroup label="Directors">' + dirs.map(a => o1('a:' + a.id, lab(a), to)).join('') + '</optgroup>' : '') + '</select>' +
    '<div class="hint">The chart puts ' + esc(x ? x.name : 'this person') + ' under this name. Empty = the manager of the department.</div></div>' +
    '<div class="full"><label>Extra roles</label><div class="xr" id="xr"></div><input type="hidden" name="extra_roles" id="xrv">' +
    '<div class="hint">For people who do more than one job, like a mechanic who is also the electrician.</div></div></div></div>';
}
function orgBlockBind(x) {
  const extra = (x?.extra_roles || []).slice();
  const roles = () => A.cache.staff.org_roles || [];
  const drawX = () => {
    $('#xrv').value = JSON.stringify(extra);
    $('#xr').innerHTML = extra.map((v, i) => '<span class="xchip">' + esc(v) + '<button type="button" data-xi="' + i + '" title="Remove">×</button></span>').join('') +
      (extra.length < 6 ? '<button type="button" class="xbtn" id="xadd">+ Add role</button><select id="xsel" hidden><option value="">Pick a role</option>' +
        roles().filter(v => !extra.includes(v) && v !== $('#jr').value).map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('') + '</select>' : '');
    $$('[data-xi]').forEach(b => b.onclick = () => { extra.splice(+b.dataset.xi, 1); drawX(); });
    if ($('#xadd')) $('#xadd').onclick = () => { $('#xadd').hidden = true; const s = $('#xsel'); s.hidden = false; s.focus(); try { s.showPicker(); } catch (e) {} };
    if ($('#xsel')) $('#xsel').onchange = e => { if (e.target.value) extra.push(e.target.value); drawX(); };
  };
  drawX();
  $('#jr').onchange = () => { const i = extra.indexOf($('#jr').value); if (i >= 0) extra.splice(i, 1); drawX(); };
  $('#nr').onclick = () => newRole(res => {
    A.cache.staff.org_roles = res.roles;
    const s = $('#jr'), cur = s.value;
    s.innerHTML = '<option value="">— No role —</option>' + res.roles.map(v => '<option value="' + esc(v) + '">' + esc(v) + '</option>').join('');
    s.value = res.role || cur; s.onchange();
  });
}
function newRole(done) {
  const d = document.createElement('div');
  d.className = 'sub';
  d.innerHTML = '<div class="box"><h2>New role</h2><form class="form"><div class="full"><label>Role name</label><input required minlength="2" maxlength="40" placeholder="Electrician">' +
    '<div class="hint">Comes in every staff member\'s Role list. Incentives still follow the department.</div></div>' +
    '<div class="full mbtns"><button type="button" class="btn" data-c>Cancel</button><button class="btn y">Add role</button></div></form></div>';
  document.body.appendChild(d);
  const close = () => d.remove(), inp = $('input', d);
  d.onclick = e => { if (e.target === d) close(); };
  $('[data-c]', d).onclick = close;
  inp.focus();
  $('form', d).onsubmit = e => { e.preventDefault(); act($('.btn.y', d), async () => { const res = await api('role_add', { name: inp.value }); close(); done(res); toast(res.message); }); };
}
// Sam 8 Dec 10:37 PM IST: Edit of an existing week off too (the managers for their own staff, the owner for everyone): the form
// opens on the staff's day now; the new day counts from the date given, the days before stay as they were
function weekOffForm(id, name, day, edit) {
  const from = A.me.today > '2026-11-13' ? A.me.today : '2026-11-13', cur = +day || 7;
  modal('<h2>' + (edit ? 'Edit week off · ' : 'Week off · ') + esc(name) + '</h2><form id="wf" class="form"><div><label>Day</label><select name="week_off_day">' + DAYS.slice(1).map((d, i) => '<option value="' + (i + 1) + '"' + (i + 1 === cur ? ' selected' : '') + '>' + d + '</option>').join('') + '</select></div>' +
    '<div><label>From date</label><input type="date" name="from" value="' + from + '" min="2026-11-13"></div><div class="full hint">' + (edit ? 'Now: ' + DAYS[cur] + '. ' : '') + 'The new day counts from this date. Old days stay as they were. Default for everyone is Sunday.</div>' +
    '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Save</button></div></form>');
  $('#wf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const res = await api('week_off_set', { id, ...formData(e.target) }); closeModal(); toast(res.message); draw(); }); };
}

/* ---------- Week off & shifts ---------- */
PAGES.weekoff = async pg => {
  const r = await api('shifts');
  const full = A.me.admin.full;
  pg.innerHTML = pageTop('Week off & shifts', 'Shop is open all 7 days. Each staff has one week off (default Sunday).', full ? '<button class="btn y" id="ns">+ New shift</button>' : '') +
    (r.not_set.length ? '<div class="alert">Week off not set (counted as Sunday): ' + r.not_set.map(u => '<span data-w="' + u.id + '" data-n="' + esc(u.name) + '" style="text-decoration:underline;cursor:pointer">' + esc(u.name) + '</span>').join(', ') + '</div>' : '') +
    '<h3>Who is off on which day</h3><div class="cards">' + r.days.map(d => '<div class="card"><h3>' + d.day + ' <span class="chip">' + d.names.length + '</span></h3><div class="mut">' +
      ((d.people || []).map(x => '<span data-w="' + x.id + '" data-n="' + esc(x.name) + '" data-d="' + d.n + '" data-e="1" class="wlink" title="Edit the week off">' + esc(x.name) + '</span>').join(', ') || '—') + '</div></div>').join('') + '</div>' +
    // Sam 8 Dec 10:37 PM IST: the week off of each staff, with Edit (managers: their own staff; owner: everyone)
    '<div class="wo-h"><h3>Week off of each staff</h3><input id="wq" placeholder="Search a name" autocomplete="off"></div>' +
    '<div id="wtab">' + table(['Staff', 'Week off', 'Since', 'Next change', ''], (r.staff || []).map(u =>
      '<tr data-q="' + esc((u.name + ' ' + u.department).toLowerCase()) + '"><td><b>' + esc(u.name) + '</b><small class="mut">' + esc(u.department) + '</small></td><td>' + DAYS[u.day] + (u.set ? '' : ' <span class="chip o">not set</span>') + '</td>' +
      '<td>' + (u.from ? dL(u.from) : '—') + '</td><td>' + (u.next_from ? DAYS[u.next_day] + ' from ' + dL(u.next_from) : '—') + '</td>' +
      '<td class="n"><button class="btn s" data-w="' + u.id + '" data-n="' + esc(u.name) + '" data-d="' + u.day + '" data-e="1">Edit</button></td></tr>'), { empty: 'No staff' }) + '</div>' +
    '<h3 style="margin-top:24px">Shifts</h3>' + table(['Name', 'Start', 'End', { t: 'Lunch', n: 1 }, { t: 'Staff', n: 1 }, ''], r.shifts.map(s =>
      '<tr><td class="bold">' + esc(s.name) + '</td><td>' + t12(s.start_time) + '</td><td>' + t12(s.end_time) + '</td><td class="n">' + s.lunch_minutes + ' min</td><td class="n">' + s.staff + '</td><td>' + (full ? '<button class="btn s" data-s="' + s.id + '">Edit</button>' : '') + '</td></tr>')) +
    '<p class="mut">Late rule is counted from each staff\'s own shift start: ' + 'grace, then late fines, then flat 50%, then half day. To move a staff to another shift, edit the staff.</p>';
  $$('[data-w]').forEach(s => s.onclick = () => weekOffForm(+s.dataset.w, s.dataset.n, +s.dataset.d || 7, !!s.dataset.e));
  $('#wq').oninput = e => { const q = e.target.value.trim().toLowerCase(); $$('#wtab tr[data-q]').forEach(t => { t.hidden = !!q && !t.dataset.q.includes(q); }); };
  const sf = s => { modal('<h2>' + (s ? 'Edit shift' : 'New shift') + '</h2><form id="shf" class="form"><div class="full"><label>Name (optional)</label><input name="name" value="' + esc(s?.name) + '"></div>' +
    '<div><label>Start</label><input type="time" name="start_time" value="' + hm(s?.start_time) + '" required></div><div><label>End</label><input type="time" name="end_time" value="' + hm(s?.end_time) + '" required></div>' +
    '<div><label>Lunch minutes</label><input name="lunch_minutes" inputmode="numeric" value="' + (s?.lunch_minutes ?? 45) + '"></div>' +
    '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Save</button></div></form>');
    $('#shf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { await api('shift_save', { id: s?.id || 0, ...formData(e.target) }); closeModal(); toast('Saved'); draw(); }); }; };
  if ($('#ns')) $('#ns').onclick = () => sf(null);
  $$('[data-s]').forEach(b => b.onclick = () => sf(r.shifts.find(s => s.id == b.dataset.s)));
};

/* ---------- Requests ---------- */
PAGES.requests = async (pg, arg) => {
  const st = arg.status || 'pending';
  const r = await api('requests', { status: st });
  pg.innerHTML = pageTop('Requests', 'Each manager approves their own team. A manager\'s own request goes to the owner.') +
    '<div class="filters"><div class="seg">' + [['pending', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, l]) => '<button data-st="' + k + '" class="' + (st === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div>' +
    table(['Staff', 'Type', 'Day(s)', 'Reason', 'Approver', 'Status', ''], r.rows.map(x =>
      '<tr><td><b>' + esc(x.name) + '</b><div class="mut">' + esc(x.dept_label) + '</div></td><td>' + REQ[x.type] + (x.punch ? ' (' + x.punch + ')' : '') + '</td>' +
      '<td>' + (x.date_from ? dL(x.date_from) + (x.date_to && x.date_to !== x.date_from ? ' – ' + dL(x.date_to) : '') : '') + (x.time_value ? '<div>' + t12(x.time_value) + '</div>' : '') + '</td>' +
      '<td style="max-width:280px">' + esc(x.reason) + (x.decision_note ? '<div class="mut">Note: ' + esc(x.decision_note) + '</div>' : '') + '</td><td>' + esc(x.decided_by || x.manager) + '</td>' +
      '<td><span class="chip ' + ({ pending: 'y', approved: 'g', rejected: 'r' }[x.status] || '') + '">' + esc(x.status) + '</span></td>' +
      '<td style="white-space:nowrap">' + (x.can_decide ? '<button class="btn s y" data-ok="' + x.id + '">Approve</button> <button class="btn s r" data-no="' + x.id + '">Reject</button>' : '') + '</td></tr>'), { empty: 'No requests' });
  $$('[data-st]').forEach(b => b.onclick = () => go('requests', { status: b.dataset.st }));
  const decide = (id, yes) => {
    const x = r.rows.find(q => q.id == id);
    modal('<h2>' + (yes ? 'Approve' : 'Reject') + ' · ' + esc(x.name) + '</h2><p>' + REQ[x.type] + ': ' + esc(x.reason) + '</p><form id="df" class="form">' +
      (yes && x.type === 'missed_punch' ? '<div><label>' + x.punch + ' time</label><input type="time" name="time" value="' + hm(x.time_value) + '"></div>' : '') +
      (yes && x.type === 'new_phone' ? '<div class="full hint">The old phone stops working for this staff.</div>' : '') +
      '<div class="full"><label>Note to staff (optional)</label><input name="note"></div><div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn ' + (yes ? 'y' : 'k') + '">' + (yes ? 'Approve' : 'Reject') + '</button></div></form>');
    $('#df').onsubmit = e => { e.preventDefault(); act($('.mbtns .btn:last-child', e.target), async () => { const res = await api('request_decide', { id, decision: yes ? 'approve' : 'reject', ...formData(e.target) }); closeModal(); toast(res.message); draw(); }); };
  };
  $$('[data-ok]').forEach(b => b.onclick = () => decide(b.dataset.ok, true));
  $$('[data-no]').forEach(b => b.onclick = () => decide(b.dataset.no, false));
};

/* ---------- Attendance ---------- */
PAGES.attendance = async (pg, arg) => {
  if (!A.cache.staff) A.cache.staff = await api('staff', { all: 1 });
  const f = { from: arg.from || A.me.today.slice(0, 8) + '01', to: arg.to || A.me.today, status: arg.status || '', user_id: arg.user_id || '', dept: arg.dept || '' };
  const r = await api('attendance', f);
  const staffOpts = A.cache.staff.rows.map(s => '<option value="' + s.id + '"' + (String(s.id) === String(f.user_id) ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('');
  const depts = [...new Set(A.cache.staff.rows.map(s => s.department))];
  pg.innerHTML = pageTop('Attendance', r.count + ' days', '<a class="btn" href="' + exportUrl('attendance', f) + '">Export (Excel)</a>' + (A.me.admin.full || true ? '<button class="btn y" id="addDay">+ Add / fix a day</button>' : '')) +
    '<div class="filters"><div><label>From</label><input type="date" id="ff" value="' + f.from + '"></div><div><label>To</label><input type="date" id="ft" value="' + f.to + '" max="' + A.me.today + '"></div>' +
    '<div><label>Staff</label><select id="fu"><option value="">All staff</option>' + staffOpts + '</select></div>' +
    (depts.length > 1 ? '<div><label>Department</label><select id="fd"><option value="">All</option>' + depts.map(d => '<option value="' + esc(d) + '"' + (d === f.dept ? ' selected' : '') + '>' + esc(A.me.depts[d] || d) + '</option>').join('') + '</select></div>' : '') +
    '<div><label>Show</label><select id="fs">' + [['', 'All days'], ['late', 'Late'], ['absent', 'Absent'], ['half_day', 'Half day'], ['leave', 'Leave'], ['week_off_worked', 'Worked on week off'], ['check', 'Needs check'], ['no_exit', 'No exit']]
      .map(([v, l]) => '<option value="' + v + '"' + (v === f.status ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div></div>' +
    table(['Date', 'Name', 'Entry', 'Lunch', 'Exit', { t: 'Hours', n: 1 }, 'Place', 'Status', ''], r.rows.slice(0, 1500).map(x =>
      '<tr class="click" data-d="' + x.user_id + '|' + x.date + '|' + (x.id || '') + '"><td>' + dL(x.date) + '</td><td class="bold">' + esc(x.name) + '</td><td>' + t12(x.entry) + '</td>' +
      '<td>' + (x.lunch_out ? t12(x.lunch_out) + '–' + t12(x.lunch_in) : '—') + '</td><td' + (x.entry && !x.exit && x.date < A.me.today ? ' class="r"' : '') + '>' + (x.entry && !x.exit && x.date < A.me.today ? 'missing' : t12(x.exit)) + '</td>' +
      '<td class="n">' + (x.hours ? (+x.hours).toFixed(1) : '') + '</td><td' + (x.needs_check ? ' class="o bold"' : '') + '>' + esc(x.place || '') + (x.needs_check ? ' ⚠' : '') + '</td>' +
      '<td><span class="chip ' + (KCHIP[x.status] || '') + '">' + esc(x.label) + '</span>' + (x.fine_pct ? ' <span class="chip' + (x.waived ? '' : ' o') + '">' + (x.waived ? 'waived' : x.fine_pct + '%') + '</span>' : '') + (x.edited ? ' <span class="chip">edited</span>' : '') + '</td>' +
      '<td><span class="btn s">Open</span></td></tr>'), { empty: 'No days for this filter' }) + (r.count > 1500 ? '<p class="mut">Showing 1500 of ' + r.count + '. Use Export for all.</p>' : '');
  const re = () => go('attendance', { from: $('#ff').value, to: $('#ft').value, user_id: $('#fu').value, status: $('#fs').value, dept: $('#fd') ? $('#fd').value : '' });
  ['#ff', '#ft', '#fu', '#fs', '#fd'].forEach(s => $(s) && ($(s).onchange = re));
  $$('tr[data-d]').forEach(t => t.onclick = () => { const [u, d, id] = t.dataset.d.split('|'); dayModal(+u, d, id ? +id : null, r.rows.find(x => x.user_id == u && x.date === d)); });
  $('#addDay').onclick = () => dayModal(f.user_id ? +f.user_id : null, A.me.today, null, null);
};
async function dayModal(uid, date, id, row) {
  let det = null;
  if (id) { try { det = await api('day_detail', { id }); } catch (e) { toast(e.message, true); } }
  const d = det ? det.row : {};
  const staffOpts = A.cache.staff.rows.map(s => '<option value="' + s.id + '"' + (s.id === uid ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('');
  const st = d.status || (row ? row.status : 'present');
  const photo = (w) => API + '?a=photo&id=' + id + '&which=' + w;
  modal('<h2>' + (row ? esc(row.name) + ' · ' + dL(date) : 'Add or fix a day') + '</h2>' +
    (det && (row.photo || row.exit_photo) ? '<div class="photos">' + (row.photo ? '<a href="' + photo('entry') + '" target="_blank"><img src="' + photo('entry') + '" alt="Entry photo"></a>' : '') + (row.exit_photo ? '<a href="' + photo('exit') + '" target="_blank"><img src="' + photo('exit') + '" alt="Exit photo"></a>' : '') + '</div>' : '') +
    (det ? '<p class="mut">' + [d.entry_place && 'In: ' + d.entry_place, d.exit_place && 'Out: ' + d.exit_place, d.face_distance && 'Face match ' + (1 - d.face_distance).toFixed(2), d.flags && 'Flags: ' + d.flags, d.fine_reason].filter(Boolean).map(esc).join(' · ') +
      (d.entry_latitude ? ' · <a target="_blank" rel="noopener" href="https://www.google.com/maps?q=' + d.entry_latitude + ',' + d.entry_longitude + '">map</a>' : '') + '</p>' : '') +
    '<form id="dyf" class="form">' + (row ? '' : '<div><label>Staff</label><select name="user_id" required><option value="">— pick —</option>' + staffOpts + '</select></div><div><label>Date</label><input type="date" name="date" value="' + date + '" max="' + A.me.today + '"></div>') +
    '<div><label>Status</label><select name="status">' + [['present', 'Present'], ['half_day', 'Half day'], ['leave', 'Leave'], ['absent', 'Absent']].map(([v, l]) => '<option value="' + v + '"' + (st === v || (v === 'present' && st === 'late') ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div>' +
    '<div><label>Entry</label><input type="time" name="entry" value="' + hm(d.entry_time) + '"></div><div><label>Lunch out</label><input type="time" name="lunch_out" value="' + hm(d.lunch_out_time) + '"></div>' +
    '<div><label>Lunch in</label><input type="time" name="lunch_in" value="' + hm(d.lunch_in_time) + '"></div><div><label>Exit</label><input type="time" name="exit" value="' + hm(d.exit_time) + '"></div>' +
    '<div class="full"><label>Why are you changing it? (kept in history)</label><input name="reason" required minlength="3"></div>' +
    '<div class="full hint">Late and fine are worked out again from the entry time and the staff\'s shift.</div>' +
    '<div class="full mbtns">' + (d.needs_check == 1 ? '<button type="button" class="btn" id="chk">Checked: OK</button>' : '') +
    (A.me.admin.full && +d.fine_percentage > 0 ? '<button type="button" class="btn" id="wv">' + (+d.fine_waived ? 'Put fine back' : 'Waive fine') + '</button>' : '') +
    '<button type="button" class="btn" onclick="closeModal()">Close</button><button class="btn y">Save change</button></div></form>' +
    (det && det.changes.length ? '<h3>History</h3>' + table(['When', 'Who', 'Change'], det.changes.map(c => '<tr><td>' + esc(c.changed_at) + '</td><td>' + esc(c.changed_by) + '</td><td>' + esc(c.reason) + '</td></tr>')) : ''), true);
  $('#dyf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const v = formData(e.target); if (row) { v.user_id = uid; v.date = date; } const res = await api('day_save', v); closeModal(); toast(res.message); draw(); }); };
  if ($('#chk')) $('#chk').onclick = e => act(e.target, async () => { await api('mark_checked', { id }); closeModal(); toast('Marked as checked'); draw(); });
  if ($('#wv')) $('#wv').onclick = () => fineWaive(id, +d.fine_waived === 1);
}
function fineWaive(id, undo) {
  if (undo) return act(null, async () => { toast((await api('fine_waive', { id, undo: 1 })).message); closeModal(); draw(); });
  modal('<h2>Waive fine</h2><form id="wvf" class="form"><div class="full"><label>Reason</label><input name="reason" required minlength="3"></div><div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Waive</button></div></form>');
  $('#wvf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { toast((await api('fine_waive', { id, reason: e.target.reason.value })).message); closeModal(); draw(); }); };
}

/* ---------- Fines ---------- */
PAGES.fines = async (pg, arg) => {
  const m = arg.month || thisMonth();
  const r = await api('fines', { month: m });
  const R = r.rules;
  pg.innerHTML = pageTop('Fines', 'Late rule from each shift start: ' + R.grace + ' min grace · first ' + R.free + ' lates free · then ' + esc(R.pcts) + '% of a day · after 75 min flat 50% · after 3 h 15 min half day',
    monthPicker('fm', m) + '<a class="btn" href="' + exportUrl('fines', { month: m }) + '">Export</a>') +
    '<div class="tiles"><div class="tile"><b class="o">' + r.total.late + '</b><span>Late days</span></div><div class="tile"><b class="o">' + r.total.half + '</b><span>Half days</span></div>' +
    (r.money ? '<div class="tile"><b class="r">' + rs(r.total.fine) + '</b><span>Fines</span></div><div class="tile"><b>' + rs(r.total.waived) + '</b><span>Waived</span></div>' +
      (r.total.ret ? '<div class="tile"><b class="r">' + rs(r.total.ret) + '</b><span>Return fines (in Fines)</span></div>' : '') : '') + '</div>' +
    (r.ret_unmatched && r.ret_unmatched.length ? '<div class="card"><b>Return fines with no staff match</b><p class="mut">The ERP fined these names: add them to Staff with the same name, then open this page again.</p>' +
      r.ret_unmatched.map(f => '<div>' + esc(f.date) + ' · <b>' + esc(f.name || '—') + '</b> · ' + rs(f.amount) + ' · ' + esc(f.reason) + '</div>').join('') + '</div>' : '') +
    table(['Staff', { t: 'Late', n: 1 }, { t: 'Half days', n: 1 }].concat(r.money ? [{ t: 'Fine', n: 1 }, { t: 'Waived', n: 1 }] : []).concat(['Days']), r.rows.map(x =>
      '<tr><td><b>' + esc(x.name) + '</b><div class="mut">' + esc(x.department) + (x.salary_set ? '' : ' · <span class="r">salary not set</span>') + '</div></td><td class="n">' + x.late + '</td><td class="n">' + x.half + '</td>' +
      (r.money ? '<td class="n r">' + rs(x.fine) + '</td><td class="n">' + rs(x.waived) + '</td>' : '') +
      '<td>' + x.days.map(d => '<span class="chip ' + (d.waived ? '' : d.status === 'half_day' ? 'o' : d.pct ? 'r' : 'y') + '" title="' + esc(d.reason || '') + '" style="margin:2px;cursor:' + (A.me.admin.full ? 'pointer' : 'default') + '" data-fw="' + d.id + '" data-wv="' + d.waived + '">' +
        dL(d.date).replace(/^\w+, /, '') + ' · ' + (d.status === 'half_day' ? 'half' : d.late + 'm ' + (d.pct ? d.pct + '%' : 'free')) + (d.waived ? ' ✓waived' : '') + '</span>').join('') +
      (x.ret || []).map(f => '<span class="chip r" title="' + esc(f.reason + (f.by ? ' · fined by ' + f.by : '')) + '" style="margin:2px">' + dL(f.date).replace(/^\w+, /, '') + ' · return' + (f.amount != null ? ' ' + rs(f.amount) : '') + '</span>').join('') + '</td></tr>'), { empty: 'No late days or fines this month' });
  $('#fm').onchange = e => go('fines', { month: e.target.value });
  if (A.me.admin.full) $$('[data-fw]').forEach(c => c.onclick = () => fineWaive(+c.dataset.fw, c.dataset.wv === '1'));
};

/* ---------- Salary ---------- */
PAGES.salary = async (pg, arg) => {
  const m = arg.month || thisMonth();
  const r = await api('salary', { month: m });
  A.sal = r;
  const sh = r.sheet;
  pg.innerHTML = pageTop('Salary · ' + mL(m), (sh ? 'Pay slips follow the salary sheet: what was paid · the table is the system\'s own count from attendance, to compare'
      : (r.running ? 'Month running: numbers so far. ' : '') + '26 days = full salary · per day = salary ÷ 26 · leave beyond free sick days and absents are cut'),
    monthPicker('sm', m) + (sh || r.can_sheet ? '<button class="btn" id="ssb">' + (sh ? 'Salary sheet' : 'Upload salary sheet') + '</button>' : '') +
    '<a class="btn" href="' + exportUrl('salary', { month: m }) + '">Export</a><a class="btn y" target="_blank" href="' + API + '?a=slip&month=' + m + '">Salary slips</a>') +
    (sh ? '<div class="alert b ishb"><span>Salary sheet <b>' + esc(sh.file || 'Excel') + '</b> · ' + sh.count + ' names · net pay <b>' + inr(sh.net) + '</b>. The pay slips show these figures.' +
      (sh.unlinked ? ' <b class="o">' + sh.unlinked + ' to link</b>' : '') + (sh.checks ? ' · <b class="o">' + sh.checks + ' to check</b>' : '') + '</span>' +
      '<span class="acts"><button class="btn s" id="sso">Open sheet</button></span></div>' : '') +
    '<div class="tiles"><div class="tile"><b>' + rs(r.total.net) + '</b><span>Net to pay' + (sh ? ' (system)' : '') + '</span></div><div class="tile"><b class="r">' + rs(r.total.fine) + '</b><span>Fines</span></div><div class="tile"><b>' + rs(r.total.pf) + '</b><span>PF</span></div><div class="tile"><b class="g">' + rs(r.total.week_off_pay) + '</b><span>Week off worked pay</span></div></div>' +
    table(['Staff', { t: 'Salary', n: 1 }, { t: 'Present', n: 1 }, { t: 'Absent', n: 1 }, { t: 'Half', n: 1 }, { t: 'Leave', n: 1 }, { t: 'Cut', n: 1 }, { t: 'Fines', n: 1 }, { t: 'PF', n: 1 }, { t: 'Week off +', n: 1 }, { t: 'Net', n: 1 }, ''], r.rows.map(x =>
      '<tr><td><b>' + esc(x.name) + '</b><div class="mut">' + esc(x.department) + '</div></td><td class="n">' + (x.salary_set ? rs(x.base) : '<span class="r">not set</span>') + '</td><td class="n">' + x.present + '</td><td class="n">' + x.absent + '</td><td class="n">' + x.half_days + '</td><td class="n">' + x.leaves + '</td>' +
      '<td class="n r">' + rs(x.absent_cut) + '</td><td class="n r">' + rs(x.fine) + '</td><td class="n">' + rs(x.pf) + '</td><td class="n g">' + rs(x.week_off_pay + x.extra_pay) + '</td><td class="n' + (sh ? '' : ' bold') + '">' + rs(x.net) +
      (sh ? '<div style="white-space:nowrap">' + (x.sheet_net === null || x.sheet_net === undefined ? '<span class="mut">not on the sheet</span>' : '<b>Paid ' + inr(x.sheet_net) + '</b>') + '</div>' : '') + '</td>' +
      '<td><a class="btn s" target="_blank" href="' + API + '?a=slip&month=' + m + '&user_id=' + x.user_id + '">Slip</a></td></tr>'));
  $('#sm').onchange = e => go('salary', { month: e.target.value });
  if ($('#ssb')) $('#ssb').onclick = () => sh ? salSheetBox() : salSheetUpload();
  if ($('#sso')) $('#sso').onclick = salSheetBox;
};

/* ---------- the salary sheet (Sam 7 Dec 9:44 PM IST, with the November salary sheet: "the pay slip must show it properly: the days
 * present, the 2 leaves from the company (1 sick, 1 casual), the absent day cut, the advance taken"). The Excel is read here like the
 * incentive sheet; the rows go to the server (lib/salsheet.php), each name is linked to a staff member and the slips show its figures. */
async function salReload() {
  const y = window.scrollY;
  try { await PAGES.salary($('#page'), { month: A.sal.month }); window.scrollTo(0, y); } catch (e) { toast(e.message, true); }
}
function salSheetBox() {
  const r = A.sal, sh = r.sheet, m = r.month;
  if (!sh) return salSheetUpload();
  const at = sh.at ? dL(sh.at) + ', ' + t12(sh.at.slice(11, 16)) : '';
  modal('<h2>Salary sheet · ' + mL(m) + '</h2>' +
    '<div class="alert b ishb"><span>Salary sheet <b>' + esc(sh.file || 'Excel') + '</b>' + (sh.by ? ' · uploaded by ' + esc(sh.by) : '') + (at ? ' · ' + at : '') + '. The pay slips show these figures: they are what was paid.</span>' +
    (r.can_sheet ? '<span class="acts"><button class="btn s" id="ssr">Upload again</button><button class="btn s r" id="ssx">Remove</button></span>' : '') + '</div>' +
    '<div class="tiles"><div class="tile"><b>' + inr(sh.net) + '</b><span>Net pay · ' + sh.count + ' names</span></div>' +
    '<div class="tile"><b class="' + (sh.unlinked ? 'o' : 'g') + '">' + sh.linked + ' of ' + sh.count + '</b><span>linked to staff' + (sh.unlinked ? ' · <b class="o">' + sh.unlinked + ' to link</b>' : ' · all linked') + '</span></div>' +
    '<div class="tile"><b class="' + (sh.checks ? 'o' : 'g') + '">' + sh.checks + '</b><span>' + (sh.checks ? 'to check: the sheet\'s figures do not add up' : 'all add up') + '</span></div></div>' +
    '<div class="ichips"><input id="sqo" placeholder="Search a name" value="' + esc(A.salQ || '') + '"></div><div id="ssbx"></div>' +
    '<p class="ifoot">Slip = the pay slip as per the sheet: days present, the 2 paid leaves (1 sick, 1 casual), the absent days cut, earnings, deductions (the advance too) and the net pay. ' +
    'Each name is linked to a staff member by itself ("auto"; "auto · check" = only part of the name matched, check it); a name it is not sure of waits for Link name, and a link you pick is remembered for the next months. ' +
    'An orange line = the sheet\'s own figures do not add up there; the slip still shows the sheet\'s net pay.</p><div class="mbtns"><button class="btn" onclick="closeModal()">Close</button></div>', true);
  $('#modal .box').style.maxWidth = '1140px';     // 8 columns: wider than the usual wide box
  const again = async () => { await salReload(); salSheetBox(); };
  const draw = () => {
    const b = $('#ssbx'); b.innerHTML = salSheetTable(r, sh);
    $$('[data-sl]', b).forEach(s => s.onchange = () => act(s, async () => { toast((await api('sal_sheet_link', { month: m, i: +s.dataset.sl, user_id: +s.value })).message); await again(); }));
    $$('[data-okl]', b).forEach(x => x.onclick = () => act(x, async () => { toast((await api('sal_sheet_link', { month: m, i: +x.dataset.okl, user_id: +x.dataset.u })).message); await again(); }));
  };
  draw();
  $('#sqo').oninput = e => { A.salQ = e.target.value; draw(); };
  if ($('#ssr')) $('#ssr').onclick = salSheetUpload;
  if ($('#ssx')) $('#ssx').onclick = () => {
    modal('<h2>Remove the salary sheet?</h2><p>' + mL(m) + ': the pay slips then show the system\'s own numbers again. You can upload the sheet again any time.</p>' +
      '<div class="mbtns"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn r" id="yes">Remove</button></div>');
    $('#yes').onclick = ev => act(ev.target, async () => { toast((await api('sal_sheet_remove', { month: m })).message); closeModal(); await salReload(); });
  };
}
const salDn = v => v === null || v === undefined ? '—' : String(Math.round(v * 10) / 10);
function salSheetTable(r, sh) {
  const q = (A.salQ || '').trim().toLowerCase(), staff = r.sheet_staff || [], on = {}, m = r.month;
  sh.rows.forEach(x => { if (x.user_id) on[x.user_id] = x; });
  const rows = sh.rows.filter(x => !q || (x.name + ' ' + x.user_name + ' ' + x.remarks).toLowerCase().includes(q));
  const pick = x => '<select data-sl="' + x.i + '" class="isel' + (x.user_id ? '' : ' o') + '"><option value="0">' + (x.user_id ? '— Not linked' : 'Link name…') + '</option>' +
    staff.map(u => { const t = on[u.id] && u.id !== x.user_id ? on[u.id] : null;
      return '<option value="' + u.id + '"' + (u.id === x.user_id ? ' selected' : '') + (t ? ' disabled' : '') + '>' + esc(u.name) + ' · ' + esc(u.dept) + (u.left ? ' · left' : '') + (t ? ' · on ' + esc(t.name) : '') + '</option>'; }).join('') + '</select>';
  const tag = x => x.user_id && x.auto ? (x.check ? ' <span class="chip o" title="Only part of the name matched: check it">auto · check</span> <button class="btn s" data-okl="' + x.i + '" data-u="' + x.user_id + '" title="The right person: keep this link">OK</button>'
    : ' <span class="chip">auto</span>') : '';
  const who = x => r.can_sheet ? pick(x) + tag(x) : x.user_id ? esc(x.user_name) : '<span class="o">Not linked</span>';
  const days = x => x.present === null ? '<span class="mut">—</span>' : '<div style="white-space:nowrap"><b>' + salDn(x.paid) + '</b> of ' + x.days + ' paid' +
    (x.absent > 0 ? ' · <span class="r">' + salDn(x.absent) + ' absent</span>' : '') + '</div><div class="mut" style="white-space:nowrap">' + salDn(x.present) + ' present' +
    (x.paid > x.present ? ' + ' + salDn(x.paid - x.present) + ' leave' : '') + '</div>';
  const sum = k => sh.rows.reduce((a, x) => a + (x[k] || 0), 0);
  return table([{ t: 'SL', n: 1 }, 'Name (sheet)', 'Staff in the system', 'Days', { t: 'Earned', n: 1 }, { t: 'Deductions', n: 1 }, { t: 'Net pay', n: 1 }, ''],
    rows.map(x => '<tr' + (x.user_id ? '' : ' class="unl"') + '><td class="n">' + esc(x.sl) + '</td><td><b>' + esc(x.name) + '</b>' + (x.remarks ? '<div class="mut">' + esc(x.remarks) + '</div>' : '') +
      (x.warn.length ? '<div class="o"><small>' + x.warn.map(esc).join(' · ') + '</small></div>' : '') + '</td><td>' + who(x) + '</td><td>' + days(x) + '</td>' +
      '<td class="n">' + inr(x.gross) + '</td><td class="n">' + (x.ded ? '<span class="r">' + inr(x.ded) + '</span>' : '<span class="mut">—</span>') +
      (x.advance ? '<div class="mut" style="white-space:nowrap">advance ' + inr(x.advance) + '</div>' : '') + '</td><td class="n bold">' + inr(x.net) + '</td>' +
      '<td><a class="btn s" target="_blank" href="' + API + '?a=slip&month=' + m + '&row=' + x.i + '">Slip</a></td></tr>')
      .concat(q || !rows.length ? [] : ['<tr class="itot2"><td></td><td><b>TOTAL</b></td><td class="mut">' + sh.linked + ' of ' + sh.count + ' linked</td><td></td><td class="n bold">' + inr(sum('gross')) + '</td><td class="n bold">' + inr(sum('ded')) + '</td><td class="n bold">' + inr(sh.net) + '</td><td></td></tr>']),
    { empty: 'Nobody matches.' });
}
/** The salary sheet's columns, by the header's own words (any case or spacing): the first column that matches, left of the
 *  incentive table (Sam's sheet has SL NO, Employee Name, Insentives, After deduction on the right). */
const SAL_HEADS = { salary: /^(monthly\s*salary|salary|gross\s*salary|ctc)(\s*\(.*\))?$/, present: /present/, paid: /free\s*leave|paid\s*days|including/, payout: /payout/,
  inc_main: /^in[cs]en/, net_salary: /^net\s*salary/, basic: /^basic(?!\s*\+)/, retaining: /^retaining/, hra: /^hra/, conveyance: /^conveyance/, medical: /^medical/,
  special: /^special/, other_allow: /^other\s*allowance/, esic_on: /^esic\s*applicable/, esic_emp: /^employee\s*esic/, esic_er: /^employer\s*esic/,
  pf_on: /^pf\s*applicable/, pf_emp: /^employee\s*pf(?!\s*%)/, pf_er: /^employer\s*pf(?!\s*%)/, pt: /^pt\b|professional\s*tax/, fine: /^fines?$/,
  advance: /advance/, psb: /pending\s*service/, ded_total: /total\s*(statutory|deduction)/, final: /final\s*net|net\s*payable/ };
const SAL_FLAGS = ['esic_on', 'pf_on'];
const SAL_NUMK = Object.keys(SAL_HEADS).filter(k => !SAL_FLAGS.includes(k)).concat(['incentive', 'incentive_paid']);
/** A cell as a number: null = empty, undefined = not a number. */
const salNum = v => { const t = String(v ?? '').replace(/[,₹\s ]|rs\.?/gi, ''); return t === '' || t === '-' ? null : isFinite(+t) ? +t : undefined; };
function salSheetPick(sheets) {
  const TOT = /^(grand\s*)?total$/i, key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  for (const s of sheets) {
    for (let h = 0; h < Math.min(20, s.rows.length); h++) {
      const hr = (s.rows[h] || []).map(x => String(x ?? '').replace(/\s+/g, ' ').trim()), lo = hr.map(x => x.toLowerCase());
      const f = (re, from = 0, to = lo.length) => { for (let i = from; i < to; i++) if (re.test(lo[i] || '')) return i; return -1; };
      const name = f(/name/), sal = f(SAL_HEADS.salary);
      if (name < 0 || sal < 0) continue;
      const name2 = f(/name/, Math.max(name, sal) + 1), end = name2 < 0 ? lo.length : name2, col = {};
      Object.entries(SAL_HEADS).forEach(([k, re]) => { const i = f(re, 0, end); if (i >= 0 && i !== name) col[k] = i; });
      if (col.present === undefined && col.payout === undefined && col.final === undefined) continue;
      const sl = f(/^(sl|s\.?\s?no|sr|serial|#)/, 0, end), rem = f(/remark|note/, 0, end);
      const inc2 = name2 < 0 ? -1 : f(/^in[cs]en|^incentive/, name2 + 1), aft2 = name2 < 0 ? -1 : f(/^after/, name2 + 1), right = {}, rows = [];
      let stop = false;
      for (let i = h + 1; i < s.rows.length; i++) {
        const c = s.rows[i] || [], v = k => k < 0 ? '' : String(c[k] ?? '').trim();
        if ((inc2 >= 0 || aft2 >= 0) && v(name2) && !TOT.test(v(name2))) right[key(v(name2))] = { incentive: v(inc2), incentive_paid: v(aft2) };
        if (stop) continue;
        const nm = v(name).replace(/\s+/g, ' ');
        if (TOT.test(nm) || TOT.test(v(sl)) || TOT.test(v(0))) { stop = true; continue; }
        if (!nm) continue;
        const x = { sl: v(sl), name: nm, remarks: v(rem) };
        Object.entries(col).forEach(([k, j]) => x[k] = v(j));
        if (Object.keys(col).some(k => !SAL_FLAGS.includes(k) && salNum(x[k]) !== null)) rows.push(x);   // a heading line has no figures
      }
      rows.forEach(x => { const t = right[key(x.name)]; if (t) Object.assign(x, t); });
      if (!rows.length) continue;
      const heads = {};
      Object.entries(col).forEach(([k, j]) => heads[k] = hr[j]);
      if (inc2 >= 0) heads.incentive = hr[inc2] + ' (incentive table)';
      if (aft2 >= 0) heads.incentive_paid = hr[aft2] + ' (incentive table)';
      return { sheet: s.name, heads, rows, right: Object.keys(right).length > 0 };
    }
  }
  throw new Error('No columns "Employee Name" and "Monthly Salary" were found in the file. The header row needs both, like the salary sheet (SL NO, Employee Name, Remarks, Monthly Salary, Actual Present Day ...).');
}
function salSheetUpload() {
  const m = A.sal.month, had = A.sal.sheet;
  modal('<h2>Salary sheet · ' + mL(m) + '</h2><p class="mut">Upload the month\'s salary sheet as it was paid: in Google Sheets File > Download > Microsoft Excel (.xlsx), or a .csv. ' +
    'It needs Employee Name and Monthly Salary; the slips also use Actual Present Day, Including 2 Free leaves, Total Payouts, Basic, HRA, Special Allowance, Employee ESIC, Employee PF, PT, Fine, ' +
    'Advance Deduction, Pending Service Bills, Total Deductions and Final Net Payable. Each name is linked to a staff member by itself; you link the rest.' +
    (had ? ' <b>This replaces the sheet uploaded before.</b>' : '') + '</p>' +
    '<input type="file" id="ssf" accept=".xlsx,.csv"><div id="ssp"></div>' +
    '<div class="mbtns"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn y" id="sss" disabled>Save</button></div>', true);
  let got = null;
  const cell = (v, days) => { const n = salNum(v); return n === undefined ? '<b class="r">' + esc(v) + '</b>' : n === null ? '<span class="mut">—</span>' : days ? salDn(n) : inr(n); };
  $('#ssf').onchange = async e => {
    const f = e.target.files[0], box = $('#ssp'); got = null; $('#sss').disabled = true;
    if (!f) { box.innerHTML = ''; return; }
    box.innerHTML = '<p class="mut">Reading…</p>';
    try {
      if (f.size > 5e6) throw new Error('The file is too big (more than 5 MB).');
      if (/\.xls$/i.test(f.name)) throw new Error('This is an old .xls file: open it in Excel, save it as .xlsx (or CSV) and upload that.');
      const p = salSheetPick(/\.csv$/i.test(f.name) ? [{ name: f.name, rows: csvRows(await f.text()) }] : await xlsxSheets(await f.arrayBuffer()));
      const bad = [];
      p.rows.forEach(x => SAL_NUMK.forEach(k => {
        const n = salNum(x[k]);
        if (n === undefined || ((k === 'present' || k === 'paid') && n !== null && (n < 0 || n > 31))) bad.push(esc(p.heads[k] || k) + ' of ' + esc(x.name) + ': "' + esc(x[k]) + '"');
      }));
      const tot = p.rows.reduce((a, x) => a + Math.round(salNum(x.final) || 0), 0);   // paid in whole rupees, as the slips
      const miss = [['present', 'Actual Present Day'], ['paid', 'Including 2 Free leaves'], ['payout', 'Total Payouts'], ['ded_total', 'Total Deductions'], ['final', 'Final Net Payable']]
        .filter(([k]) => p.heads[k] === undefined).map(([, l]) => l);
      box.innerHTML = '<div class="alert b">' + esc(p.sheet) + ': <b>' + p.rows.length + ' names</b> · net payable <b>' + inr(tot) + '</b> · ' + Object.keys(p.heads).length + ' columns read' +
        (p.right ? ', the incentive table too' : '') + '</div>' +
        (miss.length ? '<div class="alert">No column ' + miss.map(esc).join(', ') + ': the slips show less.</div>' : '') +
        (bad.length ? '<div class="alert">Not a number: ' + bad.slice(0, 6).join(', ') + (bad.length > 6 ? ' … ' + bad.length + ' cells' : '') + '. Fix these in the sheet and upload again.</div>' : '') +
        table(['SL', 'Name', { t: 'Salary', n: 1 }, { t: 'Present', n: 1 }, { t: 'Paid days', n: 1 }, { t: 'Payout', n: 1 }, { t: 'Deductions', n: 1 }, { t: 'Net payable', n: 1 }],
          p.rows.slice(0, 6).map(x => '<tr><td>' + esc(x.sl) + '</td><td>' + esc(x.name) + '</td>' + ['salary', 'present', 'paid', 'payout', 'ded_total', 'final']
            .map(k => '<td class="n">' + cell(x[k], k === 'present' || k === 'paid') + '</td>').join('') + '</tr>')) +
        (p.rows.length > 6 ? '<p class="mut">… and ' + (p.rows.length - 6) + ' more.</p>' : '');
      if (!bad.length) { got = { file: f.name, rows: p.rows }; $('#sss').disabled = false; }
    } catch (er) { box.innerHTML = '<div class="alert">' + esc(er.message) + '</div>'; }
  };
  $('#sss').onclick = e => act(e.target, async () => {
    if (!got) return;
    toast((await api('sal_sheet_save', { month: m, file: got.file, rows: got.rows })).message); closeModal(); await salReload(); salSheetBox();
  });
}

/* ---------- Incentives (Sam 1 Dec: every role, who gets how much, what is reached, at this pace) ---------- */
const inr = n => n === null || n === undefined ? '—' : (n < 0 ? '−' : '') + '₹' + Math.round(Math.abs(n)).toLocaleString('en-IN');
const INC_CHIPS = [['all', 'All'], ['mechanic', 'Mechanics'], ['advisor', 'Service advisors'], ['pharma_manager', 'Bike Pharma manager'], ['pharma_staff', 'Counter staff'], ['motolab', 'Moto Lab'], ['other', 'Other staff']];
const initials = n => String(n || '').replace(/\(.*?\)/g, ' ').split(/[^A-Za-z]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
const incBad = st => st === 'lost' || st === 'miss';
const mlL = v => '₹' + (v / 100000).toFixed(1).replace(/\.0$/, '') + ' L';
function incMonthEnd(m) { return new Date(+m.slice(0, 4), +m.slice(5, 7), 0).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
function incBar(k) {
  if (k.key === 'ml_sales' && k.ml) {
    // Sam 2 Dec 15:59 IST: the sales with GST (as the Sales Report), the incentive from the ₹5 lakh target (Settings); a month
    // worked out before it has no start: ₹6 lakh, without GST
    const net = k.ml.net, pace = k.ml.pace, st = k.ml.start || 600000, mn = k.ml.min || 500000, L = v => mlL(v).replace(' ', '');
    const top = Math.max(900000, st + 300000, (pace || 0) * 1.08, net * 1.08), pc = v => (100 * Math.min(v, top) / top).toFixed(1) + '%';
    const marks = st > mn ? [[mn, 'minimum target'], [st, 'the incentive starts'], [st + 200000, '+₹4,000 more']] : [[st, 'target: the incentive starts'], [st + 100000, '+₹2,000 more'], [st + 200000, '+₹4,000 more']];
    return '<div class="mlbar"><div class="bar big"><i style="width:' + pc(net) + '"></i>' + marks.map(([v]) => '<b class="tick" style="left:' + pc(v) + '"></b>').join('') +
      (pace ? '<em class="pace" style="left:' + pc(pace) + '" title="at this pace"></em>' : '') + '</div><div class="marks">' +
      marks.map(([v, t]) => '<span style="left:' + pc(v) + '" title="' + t + '">' + L(v) + '</span>').join('') + '</div>' +
      '<small>' + (st > mn ? L(mn) + ' minimum · ' + L(st) + ' incentive starts' : L(st) + ' target: the incentive starts') + ' · +₹1,000 every ₹50,000 · ' + (k.ml.gst_in ? 'with' : 'without') + ' GST' +
      (pace ? ' · dashed line = at this pace' : '') + '</small></div>';
  }
  return '<div class="bar"><i style="width:' + Math.round(100 * Math.max(0, Math.min(1, k.reach || 0))) + '%"></i></div>';
}
function incTyped(x, k) {
  const t = k.typed, by = t && t.by ? '<small>Typed by ' + esc(t.by.replace(/\s*\(.*\)$/, '')) + '</small>' : '';
  if (!k.can_type) return t ? '<div class="ti">' + by + '</div>' : '';
  const v = t ? t.value : '';
  const inp = k.input === 'yesno'
    ? '<select data-ik="' + k.key + '" data-iu="' + x.user_id + '"><option value="">— pick —</option><option value="1"' + (v === 1 ? ' selected' : '') + '>Yes</option><option value="0"' + (v === 0 ? ' selected' : '') + '>No</option></select>'
    : '<input data-ik="' + k.key + '" data-iu="' + x.user_id + '" inputmode="decimal" value="' + (v === '' ? '' : v) + '" placeholder="' + (k.key === 'comebacks' ? 'by itself: ' + (k.auto ?? 0) : k.fixable ? 'auto: ' + (k.auto ?? '—') : '0–100') + '">' + (k.input === 'pct' || k.input === 'score' ? '<span class="mut">%</span>' : '');
  return '<div class="ti"><label>' + (k.key === 'comebacks' ? 'Comebacks by own fault' : k.input === 'yesno' ? 'Done?' : k.fixable ? 'Change' : 'Type') + '</label>' + inp + by + '</div>';
}
function incTarget(x, k) {
  const tk = { branch_target: 'branch_target_amt', gross_margin: 'margin_target', sales: 'sales_target' }[k.key];
  if (!tk) return '';
  const t = (x.targets || {})[tk], cur = t ? t.value : '';
  const from = t && t.month && t.month !== A.inc.month ? ' (from ' + mL(t.month) + ')' : '';
  const label = tk === 'margin_target' ? 'Target margin %' : tk === 'sales_target' ? (x.counter ? 'Counter ' + x.counter.no + ' target ₹ (for ' + esc(x.counter.people.join(' + ')) + ')' : 'Own counter target ₹') : 'Month target ₹';
  if (!x.can_target) return t ? '<div class="ti"><small>' + label + ': ' + (tk === 'margin_target' ? cur + '%' : inr(cur)) + from + '</small></div>' : '';
  return '<div class="ti"><label>' + label + '</label><input data-ik="' + tk + '" data-iu="' + x.user_id + '" inputmode="decimal" value="' + (t && !from ? cur : '') + '" placeholder="' +
    (t ? (tk === 'margin_target' ? cur : Math.round(cur)) + from : tk === 'sales_target' ? '200000' : tk === 'branch_target_amt' && k.target_value ? 'auto: ' + Math.round(k.target_value) : 'type it') + '">' + '</div>';
}
// Sam 4 Dec 00:38 IST: a month with the owner's amounts shows each part's result from the system and how it is paid
function incPaid(x, k) {
  if (!x.fit || k.src === 'sheet' && !k.paid) return '';
  const w = [k.reached ? 'Reached' : k.measured ? 'Not reached' : '', k.paid || ''].filter(Boolean);
  if (!w.length) return '';
  return '<small class="tag ' + (k.status === 'mgmt' ? 'b' : k.reached ? 'g' : k.status === 'held' ? '' : k.measured ? 'r' : '') + '">' + esc(w.join(' · ')) + '</small>';
}
function incPart(x, k) {
  const full = k.max > 0 && k.amount >= k.max;
  return '<div class="ip ' + esc(k.status) + '"><div class="ipl"><span>' + esc(k.label) + '</span><b class="' + (full && k.status !== 'mgmt' ? 'g' : incBad(k.status) ? 'r' : '') + '">' + inr(k.amount) + (k.src === 'sheet' ? '' : ' <i>of ' + inr(k.max) + '</i>') + '</b></div>' +
    (k.src === 'sheet' ? '' : incBar(k)) + '<small>' + esc(k.text) + '</small>' + incPaid(x, k) + (k.warn ? '<small class="o">' + esc(k.warn) + '</small>' : '') +
    (k.cut ? '<small class="r">Cut by attendance · would be ' + inr(k.cut) + '</small>' : '') + incTyped(x, k) + incTarget(x, k) + '</div>';
}
// Sam 2 Dec 8:55 IST: teams, the attendance gate and the PDF
const pdfUrl = scope => API + '?a=incentive_pdf&month=' + encodeURIComponent(A.inc.month) + '&scope=' + encodeURIComponent(scope);
const incGate = x => x.gate && (x.gate.state === 'cut' || x.gate.state === 'risk') ? '<div class="igate ' + (x.gate.state === 'cut' ? 'r' : 'o') + '">' + esc(x.gate.text) + '</div>' : '';
function incTeamHead(tk, list, running) {
  const sh = A.inc.sheet, t = (sh.teams || []).find(y => y.key === tk) || {}, label = tk ? (A.inc.teams[tk] || tk) + ' team' : 'Other staff';
  const pc = (a, b) => b > 0 ? Math.floor(100 * a / b) : 0, T = t.types;
  let line = '';
  if (t.sales !== undefined) line = '<div class="iteam"><b class="' + (t.sales >= t.target ? 'g' : t.sales >= 0.9 * t.target ? 'o' : 'r') + '">Sales ' + inr(t.sales) + ' of ' + inr(t.target) + ' (' + pc(t.sales, t.target) + '%)</b>' +
    (T ? '<span>Counter sale ' + inr((T.regular || {}).sales + (T.mechanic || {}).sales) + ' (customers ' + inr((T.regular || {}).sales) + ', mechanics ' + inr((T.mechanic || {}).sales) + ')</span><span>Wholesale ' +
      inr((T.wholesale || {}).sales + (T.credit || {}).sales) + ' (paid ' + inr((T.wholesale || {}).sales) + ', on credit ' + inr((T.credit || {}).sales) + ')</span>' : '') +
    (t.workshop !== null && t.workshop !== undefined ? '<span class="mut">Job card parts ' + inr(t.workshop) + ': the workshop\'s, not counted</span>' : '') + '</div>';
  else if (t.job_cards !== undefined) line = '<div class="iteam">' + (t.svc ? '<b class="' + (t.svc_target > 0 ? (t.svc.sales >= t.svc_target ? 'g' : 'r') : '') + '">Service sales ' + inr(t.svc.sales) +
      (t.svc_target > 0 ? ' of ' + inr(t.svc_target) + ' (' + pc(t.svc.sales, t.svc_target) + '%)' + (t.svc.reached ? ' · target reached on ' + dL(t.svc.reached).replace(/^\w+, /, '') : '') : '') + '</b><span>Parts ' + inr(t.svc.parts) + ' · labour ' + inr(t.svc.labour) + ' · ' + t.svc.bills + ' paid bills' + (t.svc.free ? ' (' + t.svc.free + ' free services)' : '') + '</span>' : '') +
    '<span>' + t.job_cards + ' job cards completed</span>' + (t.feedback_real ? '<span>5-star ' + pc(t.five, t.rated) + '% of ' + t.rated + ' answered calls</span>' : '<span class="mut">Feedback calls not counted until they are verified</span>') +
    '<span>' + t.comebacks + ' comebacks (back within ' + (t.back_days || 15) + ' days)</span>' +
    (!t.lead_in ? '<span class="o">' + (t.lead ? esc(t.lead) + ': pick the incentive type Service manager (Staff)' : 'No service manager in this team yet') + '</span>' : '') + '</div>';
  else if (t.ml) line = '<div class="iteam"><b class="' + (t.ml.net >= t.ml.start ? 'g' : 'r') + '">Sales ' + inr(t.ml.net) + (t.ml.gst_in ? ' with' : ' without') + ' GST of ' + inr(t.ml.start) + ' (' + pc(t.ml.net, t.ml.start) + '%)' +
      (t.ml.net >= t.ml.start ? ' · target reached' : '') + '</b><span>' + t.ml.bills + ' paid bills' + (t.ml.gst_in ? ', as the Sales Report' : '') + '</span></div>';
  return '<div class="isec"><h3>' + esc(label) + '</h3><small>' + (t.lead ? 'Manager ' + esc(t.lead) + ' · ' : '') + list.length + ' staff · ' + inr(list.reduce((a, x) => a + x.total, 0)) + (running ? ' so far' : '') +
    (t.cut ? ' · <b class="r">' + t.cut + ' under ' + sh.gate_pct + '% attendance</b>' : '') + '</small><a class="btn s" href="' + pdfUrl('team:' + (tk || 'none')) + '">PDF</a></div>' + line;
}
function incPdfMenu() {
  const r = A.inc, sh = r.sheet, has = k => sh.rows.some(x => (x.team || '') === k);
  const teams = (sh.teams || []).filter(t => has(t.key || ''));
  const roles = [['advisor', 'Service advisors'], ['mechanic', 'Service mechanics'], ['pharma_staff', 'Bike Pharma counter staff'], ['motolab_staff', 'Moto Lab sales executives']].filter(([k]) => sh.rows.some(x => x.scheme === k));
  modal('<h2>PDF · ' + mL(r.month) + '</h2><p class="mut">Target, what was reached, what was earned, what was not done and how each part is worked out, with charts.</p>' +
    '<div class="pdfl">' + (r.my_team ? '' : '<a class="btn" href="' + pdfUrl('all') + '"><b>All staff</b></a>') +
    teams.map(t => '<a class="btn" href="' + pdfUrl('team:' + (t.key || 'none')) + '"><b>' + esc(t.key ? t.label + ' team' : 'Other staff') + '</b>' + (t.lead ? '<span>' + esc(t.lead) + ' + team</span>' : '') + '</a>').join('') +
    roles.map(([k, l]) => '<a class="btn" href="' + pdfUrl('scheme:' + k) + '"><b>' + l + '</b></a>').join('') + '</div>' +
    '<label>One person</label><select id="pdfu"><option value="">Pick a name</option>' + sh.rows.filter(x => x.user_id > 0).map(x => '<option value="' + x.user_id + '">' + esc(x.name) + ' · ' + esc(x.scheme_label) + '</option>').join('') + '</select>' +
    '<div class="mbtns"><button class="btn" onclick="closeModal()">Close</button></div>');
  $('#pdfu').onchange = e => { if (e.target.value) location.href = pdfUrl('user:' + e.target.value); };
}
async function incTeams() {
  let r; try { r = await api('inc_teams'); } catch (e) { return toast(e.message, true); }
  const T = r.teams, S = r.schemes;
  const tSel = x => '<select data-tt="' + x.id + '"><option value="auto"' + (x.team_set === '' ? ' selected' : '') + '>Automatic' + (x.team_set === '' ? ': ' + esc(x.team ? T[x.team] : 'no team') : '') + '</option>' +
    Object.entries(T).map(([k, l]) => '<option value="' + k + '"' + (x.team_set === k ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '<option value="none"' + (x.team_set === 'none' ? ' selected' : '') + '>No team</option></select>';
  const sSel = x => '<select data-ts="' + x.id + '"><option value=""' + (x.scheme_set === '' ? ' selected' : '') + '>Automatic' + (x.scheme_set === '' ? ': ' + esc(x.scheme_label) : '') + '</option>' +
    Object.entries(S).map(([k, l]) => '<option value="' + k + '"' + (x.scheme_set === k ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '<option value="none"' + (x.scheme_set === 'none' ? ' selected' : '') + '>No incentive</option></select>';
  const html = Object.keys(T).concat(['']).map(tk => {
    const list = r.rows.filter(x => (x.team || '') === tk); if (!list.length) return '';
    return '<h3>' + esc(tk ? T[tk] + ' team' : 'No team') + ' <span class="mut">· ' + list.length + (tk && r.leads[tk] ? ' · manager login: ' + esc(r.leads[tk]) : '') + '</span></h3>' +
      table(['Name', 'Department', 'Incentive type', 'Team'], list.map(x => '<tr><td><b>' + esc(x.name) + '</b></td><td>' + esc(x.department) + '</td><td>' + sSel(x) + '</td><td>' + tSel(x) + '</td></tr>'));
  }).join('');
  modal('<h2>Teams: who is under whom</h2><p class="mut">Pick each person\'s incentive type and team. The team decides whose page and PDF a person is on; ' +
    'each manager\'s login sees only that team. "Automatic" = by the department or the incentive type.</p>' + html + '<div class="mbtns"><button class="btn y" id="tdone">Done</button></div>', true);
  const save = (s, data) => act(s, async () => { toast((await api('inc_team_save', Object.assign({ user_id: +(s.dataset.tt || s.dataset.ts) }, data))).message); A.incTeamsDirty = true; await incTeams(); });
  $$('[data-tt]').forEach(s => s.onchange = () => save(s, { team: s.value }));
  $$('[data-ts]').forEach(s => s.onchange = () => save(s, { scheme: s.value }));
  $('#tdone').onclick = () => { closeModal(); if (A.incTeamsDirty) { A.incTeamsDirty = false; incReload(); } };
}
// Sam 11 Dec 2026: the comebacks' minus (counted by the admin panel's system, not a fine): the advisor of the last job card, the
// service manager, the counter person who never gave the part (the mechanic's share is inside First-time fix)
const CB_ROLE = { advisor: 'advisor of the last job card', manager: 'service manager', counter: 'the counter never gave the part', mechanic: 'mechanic' };
function incMinus(x) {
  const m = x.minus; if (!m || !(m.total > 0)) return '';
  const it = m.items || [];
  return '<div class="ip lost"><div class="ipl"><span>Comebacks</span><b class="r">−' + inr(m.total) + '</b></div>' +
    it.slice(0, 4).map(i => '<small>' + esc(i.vehicle) + ' back ' + esc(dL(i.day).replace(/^\w+, /, '')) + (i.what ? ' (' + esc(i.what) + ')' : '') + ' · ' + esc(CB_ROLE[i.role] || i.role) + ' ' + i.pct + '% of ' + inr(i.cost) + ' = −' + inr(i.share) + '</small>').join('') +
    (it.length > 4 ? '<small>+ ' + (it.length - 4) + ' more</small>' : '') +
    '<small class="mut">Counted by the system when a bike comes back for the same work within ' + (m.days || 15) + ' days. Not a fine; never below ₹0.</small></div>';
}
const incCtr = x => x.counter ? ' · Counter ' + x.counter.no + ' (' + esc(x.counter.brands) + ')' : '';
function incCard(x, sh) {
  const st = x.state || {};
  return '<div class="icard' + (st.cls === 'o' || st.cls === 'r' ? ' warn' : '') + '">' +
    '<div class="ih"><span class="av">' + esc(initials(x.name)) + '</span><div class="nm"><b>' + esc(x.name) + '</b><small>' + esc(x.scheme_label) + incCtr(x) + (x.link ? ' · billing: ' + esc(x.link.name) : '') + '</small></div>' +
    '<span class="chip ' + esc(st.cls) + '">' + esc(st.text) + '</span></div>' +
    '<div class="itot"><b>' + inr(x.total) + '</b><span>of ' + inr(x.max) + (x.group === 'motolab' ? ' at ' + mlL(sh.ml_start || 600000) : '') + '</span>' +
    (x.pace_total !== null && x.pace_total !== undefined ? '<small>' + inr(x.pace_total) + ' at this pace</small>' : '') + '</div>' + incGate(x) + (x.note ? '<div class="inote">' + esc(x.note) + '</div>' : '') +
    x.kpis.map(k => incPart(x, k)).join('') + incMinus(x) +
    '<div class="ift"><small>' + (sh.feed && sh.feed.built ? 'Billing read ' + t12(sh.feed.built.slice(11, 16)) : '') + '</small>' + (x.user_id > 0 ? '<button class="lk" data-det="' + x.user_id + '">Details →</button>' : '') + '</div></div>';
}
function incRows(sh) {
  const chip = A.incChip || 'all', q = (A.incQ || '').trim().toLowerCase();
  return sh.rows.filter(x => (chip === 'all' || x.chip === chip) && (!q || x.name.toLowerCase().includes(q) || (x.link && x.link.name.toLowerCase().includes(q))));
}
PAGES.incentives = async (pg, arg) => {
  const r = await api('incentives', arg.month ? { month: arg.month } : {});
  A.inc = r;
  incDraw(pg, r);
};
function incDraw(pg, r) {
  const m = r.month, sh = r.sheet, o = sh.owner || null, approved = sh.status === 'approved', running = !sh.closed;
  // Sam 3 Dec 15:56 IST: a month with the owner's amounts shows them on the cards as the incentive, part by part, and the page
  // does not say that a sheet was uploaded (the owner's list of the file is behind the Owner's sheet button)
  const view = A.incView === 'table' ? 'table' : 'cards', pay = sh.total;
  const sub = approved ? 'Approved by ' + esc(sh.approved_by || '') + (sh.approved_at ? ' · ' + dL(sh.approved_at) : '') + ' · locked'
    : sh.closed ? 'Month closed · ' + (r.can_approve ? (sh.fitted ? 'check the cards, then approve' : 'check the typed parts, then approve') : 'waits for the owner\'s approval')
    : 'Running · live from attendance, job cards and bills · day ' + sh.day + ' of ' + sh.days;
  const vb = (v, l) => '<button data-v="' + v + '"' + (view === v ? ' class="on"' : '') + '>' + l + '</button>';
  const acts = monthPicker('im', m) + '<div class="seg" id="iv">' + vb('cards', 'Cards') + vb('table', 'Table') + '</div>' +
    (r.can_sheet ? '<button class="btn" id="ishu">Owner\'s sheet</button>' : '') +
    '<a class="btn" href="' + exportUrl('incentives', { month: m }) + '">Excel</a>' +
    // Sam 4 Dec 00:38 IST: "PDF डाउनलोड का ऑप्शन भी चाहिए ऑल का": everybody's PDF in one click; the menu has teams, roles, one person
    '<a class="btn" id="ipdfall" href="' + pdfUrl(r.my_team ? 'team:' + r.my_team : 'all') + '">Download PDF (' + (r.my_team ? 'team' : 'all') + ')</a><button class="btn" id="ipdf">More PDFs</button>' +
    (r.can_teams ? '<button class="btn" id="iteams">Teams</button>' : '') +
    (r.can_approve ? (approved ? '<button class="btn" id="reo">Reopen</button>' : sh.closed ? '<button class="btn y" id="apr">Approve ' + inr(pay) + '</button>'
      : '<button class="btn" disabled title="A month is approved after it ends">Approve after ' + incMonthEnd(m) + '</button>') : '');
  {
    const notLinked = sh.rows.filter(x => x.state && x.state.text === 'Not linked').length;
    const alerts = (!sh.feed.ok && !approved ? '<div class="alert">' + esc(sh.feed.error || 'The billing numbers could not be read.') + ' Job cards, ratings, sales and the Moto Lab show when the billing answers; attendance still counts.</div>' : '') +
      ((sh.feed.missing || []).includes('bs.feedback_calls') ? '<div class="alert b">The billing login of the admin panel cannot read the feedback calls: ratings and comebacks wait until it can (the manager can type comebacks).</div>' : '') +
      (notLinked && r.can_link ? '<div class="alert b">' + notLinked + ' staff ' + (notLinked === 1 ? 'is' : 'are') + ' not linked to the billing: open Details → Billing link.</div>' : '');
    const counts = Object.assign({ all: sh.rows.length }, sh.groups || {});
    const tt = sh.to_type || { manager: 0, owner: 0 }, tl = sh.tally || {};
    const TL = running ? [['risk', 'at risk', 'o'], ['behind', 'behind', 'o'], ['lost', 'lost a part', 'r'], ['link', 'not linked', 'o'], ['err', 'billing not read', 'o']]
      : [['part', 'part earned', 'b'], ['none', 'nothing earned', 'r'], ['type', 'to type', 'o'], ['link', 'not linked', 'o'], ['err', 'billing not read', 'o']];
    const R = sh.rows.reduce((a, x) => a + ((x.reach || {}).n || 0), 0), M = sh.rows.reduce((a, x) => a + ((x.reach || {}).of || 0), 0);
    const paidN = sh.rows.filter(x => x.total > 0).length, every = sh.rows.filter(x => x.reach && x.reach.of > 0 && x.reach.n >= x.reach.of).length;
    const tiles = sh.fitted ? '<div class="tiles"><div class="tile"><b>' + inr(sh.total) + '</b><span>Incentive' + (running ? ' so far' : '') + ' · ' + paidN + ' staff</span></div>' +
      '<div class="tile"><b>' + R + ' of ' + M + '</b><span>targets reached by the system\'s numbers</span></div>' +
      '<div class="tile"><b class="g">' + every + '</b><span>reached every target</span></div>' +
      '<div class="tile"><b>' + (sh.rows.length - paidN) + '</b><span>not paid this month</span></div></div>'
      : '<div class="tile"><b>' + inr(sh.total) + '</b><span>' + (running ? 'Earned so far' : 'Earned') + ' · ' + sh.rows.length + ' staff' + (sh.pace_total !== null && sh.pace_total !== undefined ? '<br>' + inr(sh.pace_total) + ' at this pace' : '') + '</span></div>' +
      '<div class="tile"><b>' + inr(sh.max) + '</b><span>Max this month' + (counts.motolab ? ' (Moto Lab grows with sales)' : '') + '</span></div>' +
      '<div class="tile"><b class="g">' + (tl[running ? 'on' : 'full'] || 0) + '</b><span>' + (running ? 'on track' : 'full') + TL.filter(([k]) => tl[k]).map(([k, l, c]) => ' · <b class="' + c + '">' + tl[k] + ' ' + l + '</b>').join('') + '</span></div>' +
      '<div class="tile"><b' + (tt.manager + tt.owner ? ' class="o"' : '') + '>' + (tt.manager + tt.owner) + '</b><span>to type · manager ' + tt.manager + ' · owner ' + tt.owner + '</span></div></div>';
    const tilesHtml = sh.fitted ? tiles : '<div class="tiles">' + tiles;
    const chips = '<div class="ichips">' + INC_CHIPS.filter(([k]) => k === 'all' || counts[k]).map(([k, l]) => '<button data-ch="' + k + '"' + ((A.incChip || 'all') === k ? ' class="on"' : '') + '>' + l + '<i>' + (counts[k] || 0) + '</i></button>').join('') +
      '<input id="iq" placeholder="Search a name" value="' + esc(A.incQ || '') + '"></div>';
    pg.innerHTML = pageTop('Incentives · ' + mL(m), sub, acts) + alerts + tilesHtml + chips + '<div id="ibody"></div>' +
      (sh.fitted ? '<p class="ifoot">Each part shows its result from the system: attendance, job cards, bills, parts requests and the Daily Order Sheet. Bar = how far the result went towards the target. ' +
        'Reached = the numbers reached the target. Approved by management = paid although the numbers fell short. Not paid this month = management did not pay that part this month. ' +
        'Details → shows every job card, late day and day off behind it. After the month ends the owner approves it and the month locks.</p>' : '<p class="ifoot">Bar = how much of the part is reached so far. Green amount = earned in full. "At this pace" = what the month gives if the rest of the month goes like the days so far. ' +
      'Typed parts: the owner types them; everything else updates by itself from attendance, job cards, feedback calls and bills. ' +
      (sh.gate_pct > 0 ? 'Attendance is a must: present on fewer than ' + sh.gate_pct + '% of the working days = no incentive that month (Settings). ' : '') +
      'Teams: the owner picks who is under whom. After the month ends the owner approves it and the month locks.</p>');
  }
  const body = () => {
    const ib = $('#ibody');
    {
      const rows = incRows(sh);
      if (!rows.length) { ib.innerHTML = '<p class="mut">' + (sh.rows.length ? 'Nobody matches.' : 'No staff with incentives.') + '</p>'; return; }
      if (view === 'table') {
        ib.innerHTML = table(['Staff', 'Role', { t: sh.fitted ? 'Incentive' : 'Earned', n: 1 }, { t: 'Max', n: 1 }, { t: 'At this pace', n: 1 }, 'Status', 'Parts'], rows.map(x =>
          '<tr' + (x.user_id > 0 ? ' class="click" data-det="' + x.user_id + '"' : '') + '><td><b>' + esc(x.name) + '</b>' + (x.link ? '<div class="mut">billing: ' + esc(x.link.name) + '</div>' : '') + (x.note ? '<div class="mut">' + esc(x.note) + '</div>' : '') + '</td><td>' + esc(x.scheme_label) + incCtr(x) + '</td>' +
          '<td class="n bold">' + inr(x.total) + '</td><td class="n">' + inr(x.max) + '</td><td class="n">' + (x.pace_total === null || x.pace_total === undefined ? '—' : inr(x.pace_total)) + '</td>' +
          '<td><span class="chip ' + esc(x.state.cls) + '">' + esc(x.state.text) + '</span></td><td class="parts">' +
          x.kpis.map(k => '<span class="' + (k.status === 'mgmt' ? 'b' : k.max > 0 && k.amount >= k.max ? 'g' : incBad(k.status) ? 'r' : '') + '"' + (k.paid ? ' title="' + esc(k.paid) + '"' : '') + '>' + esc(k.label) + ' ' + inr(k.amount) + (x.fit && k.reached ? ' ✓' : '') + '</span>').join(' · ') + (x.minus && x.minus.total > 0 ? ' · <span class="r">Comebacks −' + inr(x.minus.total) + '</span>' : '') + '</td></tr>'));
      } else {
        ib.innerHTML = Object.keys(r.teams || {}).concat(['']).map(tk => {     // by team (Sam 2 Dec): the manager first
          const list = rows.filter(x => (x.team || '') === tk); if (!list.length) return '';
          return incTeamHead(tk, list, running) + '<div class="icards">' + list.map(x => incCard(x, sh)).join('') + '</div>';
        }).join('');
      }
    }
    $$('[data-det]', ib).forEach(b => b.onclick = e => { if (e.target.closest('input,select,label')) return; incDetail(+b.dataset.det); });
    $$('[data-ik]', ib).forEach(i => i.onchange = () => incSave(+i.dataset.iu, i.dataset.ik, i.value));
  };
  body();
  $('#im').onchange = e => go('incentives', { month: e.target.value });
  $('#ipdf').onclick = incPdfMenu;
  if ($('#iteams')) $('#iteams').onclick = incTeams;
  $$('#iv button').forEach(b => b.onclick = () => { A.incView = b.dataset.v; incDraw(pg, r); });
  $$('[data-ch]').forEach(b => b.onclick = () => { A.incChip = b.dataset.ch; $$('[data-ch]').forEach(x => x.classList.toggle('on', x === b)); body(); });
  $('#iq').oninput = e => { A.incQ = e.target.value; body(); };
  if ($('#ishu')) $('#ishu').onclick = incSheetBox;
  if ($('#apr')) $('#apr').onclick = () => {
    const left = (sh.to_type.manager || 0) + (sh.to_type.owner || 0);
    modal('<h2>Approve incentives?</h2><p>' + mL(m) + ': total <b>' + inr(sh.total) + '</b> for ' + sh.rows.length + ' staff.' + (o && o.unlinked ? ' <b class="o">' + o.unlinked + (o.unlinked > 1 ? ' names' : ' name') + ' of the owner\'s sheet ' + (o.unlinked > 1 ? 'are' : 'is') + ' not linked to staff yet.</b>' : '') +
      (left ? ' <b class="o">' + left + ' typed part' + (left > 1 ? 's are' : ' is') + ' still empty and count as ₹0.</b>' : '') +
      ' After this the numbers are locked (you can reopen).</p><div class="mbtns"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn y" id="yes">Approve</button></div>');
    $('#yes').onclick = ev => act(ev.target, async () => { toast((await api('incentive_approve', { month: m })).message); closeModal(); incReload(); });
  };
  if ($('#reo')) $('#reo').onclick = e => act(e.target, async () => { toast((await api('incentive_approve', { month: m, reopen: 1 })).message); incReload(); });
}

/* ---------- the owner's sheet (Sam 2 Dec 16:28 IST: "in system if not then give option name link it") ---------- */
/** Sam 3 Dec 15:56 IST: the page does not show the sheet; its list (links, upload again, remove) opens from the Owner's sheet button. */
function incSheetBox() {
  const r = A.inc, o = r.sheet.owner, m = r.month;
  if (!o) return incSheetUpload();
  modal('<h2>Owner\'s sheet · ' + mL(m) + '</h2>' + incOwnerTop(r, o) + '<div class="ichips"><input id="iqo" placeholder="Search a name" value="' + esc(A.incQ || '') + '"></div><div id="iob"></div>' +
    '<p class="ifoot">The owner\'s Excel for the month: the cards show each person\'s amount from it, part by part, and Excel gives the same sheet back. ' +
    'Each name is linked to a staff member by itself ("auto"; "auto · check" = only part of the name matched, check it); a name it is not sure of waits for Link name, and a link you pick is remembered for the next months. ' +
    '"System worked out" = what the system\'s own rules gave that person, only for you to compare.</p><div class="mbtns"><button class="btn" onclick="closeModal()">Close</button></div>', true);
  const again = async () => { await incReload(); incSheetBox(); };
  const draw = () => {
    const ob = $('#iob'); ob.innerHTML = incOwnerTable(r, o);
    $$('[data-sl]', ob).forEach(s => s.onchange = () => act(s, async () => { toast((await api('inc_sheet_link', { month: m, i: +s.dataset.sl, user_id: +s.value })).message); await again(); }));
    $$('[data-okl]', ob).forEach(b => b.onclick = () => act(b, async () => { toast((await api('inc_sheet_link', { month: m, i: +b.dataset.okl, user_id: +b.dataset.u })).message); await again(); }));
    $$('[data-det]', ob).forEach(b => b.onclick = () => incDetail(+b.dataset.det));
  };
  draw();
  $('#iqo').oninput = e => { A.incQ = e.target.value; draw(); };
  if ($('#ishr')) $('#ishr').onclick = incSheetUpload;
  if ($('#ishx')) $('#ishx').onclick = () => {
    modal('<h2>Remove the owner\'s sheet?</h2><p>' + mL(m) + ': the cards then show the system\'s own amounts again. You can upload the sheet again any time.</p>' +
      '<div class="mbtns"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn r" id="yes">Remove</button></div>');
    $('#yes').onclick = ev => act(ev.target, async () => { toast((await api('inc_sheet_remove', { month: m })).message); closeModal(); await incReload(); });
  };
}
function incOwnerTop(r, o) {
  const at = o.at ? dL(o.at) + ', ' + t12(o.at.slice(11, 16)) : '';
  return '<div class="alert b ishb"><span>Owner\'s sheet <b>' + esc(o.file || 'Excel') + '</b>' + (o.by ? ' · uploaded by ' + esc(o.by) : '') + (at ? ' · ' + at : '') + '. These names and amounts are what is paid.</span>' +
    (r.can_sheet ? '<span class="acts"><button class="btn s" id="ishr">Upload again</button><button class="btn s r" id="ishx">Remove</button></span>' : '') + '</div>' +
    '<div class="tiles"><div class="tile"><b>' + inr(o.total) + '</b><span>To pay · ' + o.count + ' names</span></div>' +
    '<div class="tile"><b class="' + (o.unlinked ? 'o' : 'g') + '">' + o.linked + ' of ' + o.count + '</b><span>linked to staff' + (o.unlinked ? ' · <b class="o">' + o.unlinked + ' to link</b>' : ' · all linked') + (r.can_sheet && o.checks ? ' · <b class="o">' + o.checks + ' to check</b>' : '') + '</span></div>' +
    '<div class="tile"><b>' + inr(o.sys_total) + '</b><span>System worked out for the linked staff, only to compare</span></div></div>';
}
function incOwnerTable(r, o) {
  const q = (A.incQ || '').trim().toLowerCase(), staff = r.sheet_staff || [], on = {};
  o.rows.forEach(x => { if (x.user_id) on[x.user_id] = x; });
  const rows = o.rows.filter(x => !q || (x.name + ' ' + x.user_name + ' ' + x.remarks).toLowerCase().includes(q));
  const pick = x => '<select data-sl="' + x.i + '" class="isel' + (x.user_id ? '' : ' o') + '"><option value="0">' + (x.user_id ? '— Not linked' : 'Link name…') + '</option>' +
    staff.map(u => { const t = on[u.id] && u.id !== x.user_id ? on[u.id] : null;
      return '<option value="' + u.id + '"' + (u.id === x.user_id ? ' selected' : '') + (t ? ' disabled' : '') + '>' + esc(u.name) + ' · ' + esc(u.dept) + (u.left ? ' · left' : '') + (t ? ' · on ' + esc(t.name) : '') + '</option>'; }).join('') + '</select>';
  const tag = x => x.user_id && x.auto ? (x.check ? ' <span class="chip o" title="Only part of the name matched: check it">auto · check</span> <button class="btn s" data-okl="' + x.i + '" data-u="' + x.user_id + '" title="The right person: keep this link">OK</button>'
    : ' <span class="chip">auto</span>') : '';
  const who = x => (r.can_sheet ? pick(x) : x.user_id ? esc(x.user_name) : '<span class="o">Not linked</span>') + (r.can_sheet ? tag(x) : '');
  return table([{ t: 'SL', n: 1 }, 'Name (Excel)', 'Staff in the system', 'Remarks', { t: 'Incentive', n: 1 }, { t: 'System worked out', n: 1 }, ''],
    rows.map(x => '<tr' + (x.user_id ? '' : ' class="unl"') + '><td class="n">' + esc(x.sl) + '</td><td><b>' + esc(x.name) + '</b></td><td>' + who(x) + '</td><td>' + esc(x.remarks) + '</td>' +
      '<td class="n bold">' + inr(x.amount) + '</td><td class="n">' + (x.sys ? inr(x.sys.total) + '<div class="mut">' + esc(x.sys.label) + '</div>' : '<span class="mut">—</span>') + '</td>' +
      '<td>' + (x.sys ? '<button class="lk" data-det="' + x.user_id + '">Details →</button>' : '') + '</td></tr>')
      .concat(q || !rows.length ? [] : ['<tr class="itot2"><td></td><td><b>TOTAL</b></td><td class="mut">' + o.linked + ' of ' + o.count + ' linked</td><td></td><td class="n bold">' + inr(o.total) + '</td><td class="n mut">' + inr(o.sys_total) + '</td><td></td></tr>']),
    { empty: 'Nobody matches.' });
}
function incSheetUpload() {
  const m = A.inc.month, had = A.inc.sheet.owner;
  modal('<h2>Owner\'s sheet · ' + mL(m) + '</h2><p class="mut">Upload the owner\'s incentive Excel (.xlsx or .csv) with the columns SL NO, Employee Name, Remarks and Incentives. ' +
    'The cards then show these amounts, part by part: they are what is paid. Each name is linked to a staff member by itself; you link the rest.' +
    (had ? ' <b>This replaces the sheet uploaded before.</b>' : '') + '</p>' +
    '<input type="file" id="shf" accept=".xlsx,.csv"><div id="shp"></div>' +
    '<div class="mbtns"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn y" id="shs" disabled>Save</button></div>', true);
  let got = null;
  $('#shf').onchange = async e => {
    const f = e.target.files[0], box = $('#shp'); got = null; $('#shs').disabled = true;
    if (!f) { box.innerHTML = ''; return; }
    box.innerHTML = '<p class="mut">Reading…</p>';
    try {
      if (f.size > 5e6) throw new Error('The file is too big (more than 5 MB).');
      if (/\.xls$/i.test(f.name)) throw new Error('This is an old .xls file: open it in Excel, save it as .xlsx (or CSV) and upload that.');
      const p = sheetPick(/\.csv$/i.test(f.name) ? [{ name: f.name, rows: csvRows(await f.text()) }] : await xlsxSheets(await f.arrayBuffer()));
      const num = v => +String(v ?? '').replace(/[,₹\s]|rs\.?/gi, ''), ok = v => String(v ?? '').trim() === '' || !isNaN(num(v));
      const sum = p.rows.reduce((a, x) => a + (ok(x.amount) ? num(x.amount) : 0), 0), bad = p.rows.filter(x => !ok(x.amount));
      const ft = p.total === null || String(p.total).trim() === '' || !ok(p.total) ? null : num(p.total);
      box.innerHTML = '<div class="alert b">' + esc(p.sheet) + ': <b>' + p.rows.length + ' names</b> · total <b>' + inr(sum) + '</b> · columns ' + p.heads.map(esc).join(', ') +
        (ft !== null && Math.abs(ft - sum) < 1 ? ' · the file\'s TOTAL is the same ✓' : '') + '</div>' +
        (ft !== null && Math.abs(ft - sum) >= 1 ? '<div class="alert">The TOTAL row of the file says ' + inr(ft) + ', the names add up to ' + inr(sum) + '. The amounts of the names are used.</div>' : '') +
        (bad.length ? '<div class="alert">Not a number: ' + bad.slice(0, 5).map(x => esc(x.name) + ' "' + esc(x.amount) + '"').join(', ') + '. Fix these in the Excel and upload again.</div>' : '') +
        table(['SL', 'Name', 'Remarks', { t: 'Incentive', n: 1 }], p.rows.slice(0, 5).map(x => '<tr><td>' + esc(x.sl) + '</td><td>' + esc(x.name) + '</td><td>' + esc(x.remarks) + '</td><td class="n">' + (ok(x.amount) ? inr(num(x.amount)) : '<b class="r">' + esc(x.amount) + '</b>') + '</td></tr>')) +
        (p.rows.length > 5 ? '<p class="mut">… and ' + (p.rows.length - 5) + ' more.</p>' : '');
      if (!bad.length) { got = { file: f.name, rows: p.rows }; $('#shs').disabled = false; }
    } catch (er) { box.innerHTML = '<div class="alert">' + esc(er.message) + '</div>'; }
  };
  $('#shs').onclick = e => act(e.target, async () => {
    if (!got) return;
    toast((await api('inc_sheet_save', { month: m, file: got.file, rows: got.rows })).message); closeModal(); await incReload(); incSheetBox();
  });
}
/** The owner's columns in the first sheet that has them: a header row with "Name" and "Incentive" ("Insentives" too), and
 *  SL NO / Remarks when there; the rows run to the TOTAL row. */
function sheetPick(sheets) {
  const TOT = /^(grand\s*)?total$/i;
  for (const s of sheets) {
    for (let h = 0; h < Math.min(20, s.rows.length); h++) {
      const hr = (s.rows[h] || []).map(x => String(x ?? '').trim()), f = re => hr.findIndex(x => re.test(x));
      const name = f(/name/i), amt = f(/^in[cs]en|incentive/i);
      if (name < 0 || amt < 0) continue;
      const sl = f(/^(sl|s\.?\s?no|sr|serial|#)/i), rem = f(/remark|note/i), rows = [];
      let total = null;
      for (let i = h + 1; i < s.rows.length; i++) {
        const c = s.rows[i] || [], v = k => k < 0 ? '' : String(c[k] ?? '').trim(), nm = v(name);
        if (TOT.test(nm) || TOT.test(v(sl)) || TOT.test(v(0))) { total = v(amt); break; }
        if (nm) rows.push({ sl: v(sl), name: nm, remarks: v(rem), amount: v(amt) });
      }
      if (rows.length) return { sheet: s.name, heads: [sl, name, rem, amt].filter(k => k >= 0).map(k => hr[k]), rows, total };
    }
  }
  throw new Error('No columns "Name" and "Incentive" were found in the file. The header row needs both, like the owner\'s sheet (SL NO, Employee Name, Remarks, Incentives).');
}
function csvRows(t) {
  t = t.replace(/^﻿/, '');
  const head = t.slice(0, t.search(/\r?\n|$/)), d = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0], rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch !== '"') f += ch; else if (t[i + 1] === '"') { f += '"'; i++; } else q = false; }
    else if (ch === '"') q = true;
    else if (ch === d) { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
/** An .xlsx read in the browser (no library): its sheets as rows of cell texts, the cached values of formulas. */
async function xlsxSheets(buf) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot read .xlsx files: save the sheet as CSV in Excel and upload that.');
  let z;
  try { z = await unzip(buf, n => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(n)); }
  catch (e) { throw new Error('The file could not be read as an Excel (.xlsx) file. Open it in Excel, save it again (or as CSV) and upload that.'); }
  const X = s => new DOMParser().parseFromString(s || '<x/>', 'application/xml'), T = (el, n) => Array.from(el.getElementsByTagNameNS('*', n));
  const tx = el => T(el, 't').filter(t => !t.parentNode || t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const ss = T(X(z['xl/sharedStrings.xml']), 'si').map(tx), rel = {};
  T(X(z['xl/_rels/workbook.xml.rels']), 'Relationship').forEach(x => rel[x.getAttribute('Id')] = x.getAttribute('Target'));
  let list = T(X(z['xl/workbook.xml']), 'sheet').map(s => {
    const id = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id');
    return { name: s.getAttribute('name'), path: 'xl/' + String(rel[id] || '').replace(/^\/?(xl\/)?/, '') };
  }).filter(s => z[s.path]);
  if (!list.length) list = Object.keys(z).filter(n => n.startsWith('xl/worksheets/')).sort().map(path => ({ name: path.split('/').pop(), path }));
  return list.map(s => {
    const rows = [];
    T(X(z[s.path]), 'row').forEach((row, ri) => {
      const ra = row.getAttribute('r'), cells = [];
      T(row, 'c').forEach((c, ci) => {
        const ref = (c.getAttribute('r') || '').replace(/\d+$/, ''), t = c.getAttribute('t'), ve = T(c, 'v')[0], v = ve ? ve.textContent : '';
        let col = ci;
        if (ref) { col = 0; for (const ch of ref.toUpperCase()) col = col * 26 + ch.charCodeAt(0) - 64; col--; }
        cells[col] = t === 's' ? (ss[+v] ?? '') : t === 'inlineStr' ? tx(c) : t === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : t === 'e' ? '' : v;
      });
      rows[ra ? +ra - 1 : ri] = Array.from(cells, x => x ?? '');
    });
    return { name: s.name, rows: Array.from(rows, x => x || []) };
  });
}
async function unzip(buf, want) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), td = new TextDecoder(), out = {};
  let e = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('not a zip');
  let p = v.getUint32(e + 16, true);
  for (let k = v.getUint16(e + 10, true); k > 0; k--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error('bad zip');
    const meth = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), lo = v.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!want(name)) continue;
    const s = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), data = u8.subarray(s, s + size);
    if (meth === 0) out[name] = td.decode(data);
    else if (meth === 8) out[name] = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    else throw new Error('packing ' + meth);
  }
  return out;
}
async function incReload() {
  const y = window.scrollY, pg = $('#page');
  try { await PAGES.incentives(pg, Object.assign({}, A.arg, { month: A.inc ? A.inc.month : undefined })); window.scrollTo(0, y); } catch (e) { toast(e.message, true); }
}
function incSave(uid, kpi, value) {
  act(null, async () => {
    const res = await api('incentive_save', { month: A.inc.month, user_id: uid, kpi, value });
    toast(res.message); closeModal(); await incReload();
  });
}
function incDetail(uid) {
  const r = A.inc, sh = r.sheet, x = sh.rows.find(y => y.user_id === uid);
  if (!x) return;
  const a = x.attendance, d = x.details || {}, ak = x.kpis.find(k => k.key === 'attendance') || {}, pk = x.kpis.find(k => k.key === 'punctuality') || {};
  const parts = '<div class="tw"><table><thead><tr><th>Part</th><th>' + (x.fit ? 'Result (from the system)' : 'This month') + '</th><th class="n">' + (x.fit ? 'Paid' : 'Earned') + '</th><th class="n">Max</th></tr></thead><tbody>' + x.kpis.map(k =>
    '<tr><td><b>' + esc(k.label) + '</b>' + (k.need ? '<div><small>' + (x.fit ? 'Target: ' : 'Needs: ') + esc(k.need) + '</small></div>' : '') + '<div class="mut">' + esc(k.help) + '</div></td><td>' + esc(k.text) + (k.warn ? '<div class="o">' + esc(k.warn) + '</div>' : '') + (k.hint ? '<div class="mut">' + esc(k.hint) + '</div>' : '') +
    (x.fit ? '<div class="ip">' + incPaid(x, k) + '</div>' : '') +
    (k.cut ? '<div class="r">Cut by attendance · would be ' + inr(k.cut) + '</div>' : '') +
    (k.typed && k.typed.by ? '<div class="mut">Typed by ' + esc(k.typed.by) + (k.typed.note ? ': ' + esc(k.typed.note) : '') + '</div>' : '') + '</td>' +
    '<td class="n ' + (x.fit && k.status === 'mgmt' ? 'b' : k.max > 0 && k.amount >= k.max ? 'g' : incBad(k.status) ? 'r' : '') + '"><b>' + inr(k.amount) + '</b>' + (k.pace_amount !== null && k.pace_amount !== undefined && k.pace_amount !== k.amount ? '<div class="mut">' + inr(k.pace_amount) + ' at pace</div>' : '') + '</td><td class="n">' + inr(k.max) + '</td></tr>').join('') +
    (x.minus && x.minus.total > 0 ? '<tr><td><b>Comebacks</b><div class="mut">Counted by the system: a bike back within ' + (x.minus.days || 15) + ' days for the same work. Not a fine; never below ₹0.</div></td><td>' +
      (x.minus.items || []).map(i => esc(i.vehicle) + ' back ' + esc(dL(i.day).replace(/^\w+, /, '')) + (i.what ? ' (' + esc(i.what) + ')' : '') + ' · ' + esc(CB_ROLE[i.role] || i.role) + ' ' + i.pct + '% of ' + inr(i.cost) + ' = −' + inr(i.share)).join('<br>') +
      '</td><td class="n r"><b>−' + inr(x.minus.total) + '</b></td><td class="n">—</td></tr>' : '') + '</tbody></table></div>';
  // Sam 2 Dec 9:50 + 10:08 IST: the Bike Pharma manager and the service manager do not mark attendance: no days, no late list
  const att = ak.free ? '<div class="dbox"><h4>Attendance</h4><p>Not needed for this role (' + esc(String(ak.text || '').replace(/^Always paid: /, '')) + '): the attendance and on-time parts are always paid in full.</p></div>' :
    '<div class="dbox2"><div class="dbox"><h4>Attendance</h4><p>' + a.attended + ' of ' + (a.working_days - a.upcoming) + ' working days' + (a.upcoming ? ' so far · ' + a.upcoming + ' to come' : '') + '<br>Absent ' + a.absent + ' · leave ' + a.leaves + ' · half days ' + a.half_days +
    (a.week_offs !== undefined ? '<br>Week offs ' + a.week_offs + (a.week_off_worked ? ' (worked ' + a.week_off_worked + ')' : '') + (a.holiday ? ' · shop holidays ' + a.holiday : '') + ' · extra days off <b' + (a.extra_off > 1 ? ' class="r"' : '') + '>' + a.extra_off + '</b>' : '') + '</p>' +
    (ak.warn ? '<p class="o">' + esc(ak.warn) + '</p>' : ak.hint ? '<p class="mut">' + esc(ak.hint) + '</p>' : '') + '</div>' +
    '<div class="dbox"><h4>Punctuality</h4><p>' + a.late + ' late day' + (a.late === 1 ? '' : 's') + '</p>' + (pk.hint && !(a.late_days || []).length ? '<p class="mut">' + esc(pk.hint) + '</p>' : '') + '</div></div>' +
    // Sam 2 Dec 9:55 IST: when each late day was (the entry time) and each day off
    ((a.late_days || []).length ? '<h3>Late days (' + a.late_days.length + ')</h3>' + table(['Day', 'Came in', 'After the shift start + grace'], a.late_days.map(d => '<tr><td>' + dL(d.date) + '</td><td><b>' + esc(d.in || '—') + '</b></td><td class="r">' + (d.min > 0 ? d.min + ' min' : 'late') + '</td></tr>')) : '') +
    ((a.off_days || []).length ? '<h3>Days off on working days (' + a.off_days.length + ')</h3><p class="mut">The week offs and the shop holidays are not here.</p>' + table(['Day', 'What'], a.off_days.map(d => '<tr><td>' + dL(d.date) + '</td><td>' + esc(d.kind) + '</td></tr>')) : '');
  let cmp = '';
  const list = (sh.compare || {})[x.scheme] || [];
  if (list.length > 1) {
    const top = Math.max(1, ...list.map(c => c.v));
    cmp = '<h3>' + (x.scheme === 'advisor' ? 'Service vehicles of each advisor (top = ₹2,000, the others by share)' : 'Job cards of each mechanic (' + (x.kpis.find(k => k.key === 'vehicles') || {}).text + ')') + '</h3><div class="cmp">' +
      list.slice(0, 14).map(c => '<div class="' + (c.name === x.name ? 'me' : '') + '"><span>' + esc(c.name) + '</span><div class="bar"><i style="width:' + Math.round(100 * c.v / top) + '%"></i></div><b>' + c.v + '</b></div>').join('') + '</div>';
  }
  const rep = d.repeat && d.repeat.length ? '<h3>Repeat customers (' + d.repeat.length + ')</h3><p class="mut">A vehicle with a job card this month that had a completed job card before this month (in the 12 months before, more than ' + (d.back_days || 15) + ' days before) goes to the ' +
    (x.scheme === 'advisor' ? 'advisor' : 'mechanic') + ' of that earlier job card, whoever makes the new one. Each vehicle once a month.</p>' +
    table(['Customer', 'Earlier job card', 'This month'], d.repeat.map(v => '<tr><td><b>' + esc(v.vehicle) + '</b>' + (v.cust || v.model ? '<div class="mut">' + esc([v.cust, v.model].filter(Boolean).join(' · ')) + '</div>' : '') + '</td><td>#' + v.earlier.jc + ' · ' + dL(v.earlier.day) + (v.earlier.what ? ' · ' + esc(v.earlier.what) : '') + '<div class="mut">made by ' + esc(v.earlier.adv) + ' · mechanic ' + esc(v.earlier.mech) + '</div></td>' +
      '<td>#' + v.now.jc + ' · ' + dL(v.now.day) + (v.now.what ? ' · ' + esc(v.now.what) : '') + '<div class="mut">made by ' + esc(v.now.adv) + (v.now.done ? '' : ' · not completed yet') + '</div></td></tr>')) :
    (['mechanic', 'advisor'].includes(x.scheme) && x.link ? '<h3>Repeat customers</h3><p class="mut">No repeat customer this month.</p>' : '');
  const back = d.back && d.back.length ? '<h3>Vehicles back within ' + (d.back_days || 15) + ' days (' + d.back.length + ')</h3><p class="mut">Each counts as a comeback for First-time fix unless the mechanic manager types otherwise (a new problem, a part defect).</p>' +
    table(['Vehicle', 'Completed', 'Back'], d.back.map(b => '<tr><td><b>' + esc(b.vehicle) + '</b>' + (b.cust ? '<div class="mut">' + esc(b.cust) + '</div>' : '') + '<div class="mut">job card #' + b.jc + '</div></td><td>' + dL(b.done) + '</td><td>#' + b.again.jc + ' · ' + dL(b.again.day) +
      (b.again.what ? '<div class="mut">' + esc(b.again.what) + ' · made by ' + esc(b.again.adv) + '</div>' : '') + '</td></tr>')) : '';
  const jobs = d.jobs && d.jobs.length ? '<h3>Job cards completed this month (' + d.vehicles + ')</h3>' + table(['Completed', 'Vehicle', 'Customer · bike', 'Work'], d.jobs.map(j =>
    '<tr><td>' + dL(j.done) + '<div class="mut">#' + j.jc + '</div></td><td><b>' + esc(j.vehicle) + '</b></td><td>' + esc([j.cust, j.model].filter(Boolean).join(' · ') || '—') + '</td><td>' + esc(j.what || '—') + '</td></tr>')) +
    (d.vehicles > d.jobs.length ? '<p class="mut">The first ' + d.jobs.length + ' are listed.</p>' : '') : '';
  const K = d.stock;
  const stock = K && K.parts ? '<h3>Parts in stock: data clean ' + Math.floor(100 * K.clean / K.parts) + '%</h3><p class="mut">' + K.clean.toLocaleString('en-IN') + ' of ' + K.parts.toLocaleString('en-IN') + ' parts in stock have a purchase price and a selling price above it. Pending ' +
    (K.no_cost + K.no_margin).toLocaleString('en-IN') + ': ' + K.no_margin.toLocaleString('en-IN') + ' with no margin, ' + K.no_cost.toLocaleString('en-IN') + ' with no purchase price, worth ' + inr(K.pending_value) + ' at the selling price. The biggest first:</p>' +
    table(['Part', 'Stock', 'Purchase', 'Selling', 'Pending'], (K.pending || []).map(q => '<tr><td><b>' + esc(q.pno || '—') + '</b><div class="mut">' + esc([q.name, q.brand].filter(Boolean).join(' · ')) + '</div></td><td>' + q.stock + '</td><td>' + (q.cost > 0 ? inr(q.cost) : '—') + '</td><td>' + inr(q.price) + '</td><td class="r">' + esc(q.why) + '</td></tr>')) : '';
  // Sam 2 Dec 10:14 IST, the service manager: how the service sales came (week by week, who made the job cards, who worked, what work)
  const SV = (x.kpis.find(k => k.key === 'svc_sales') || {}).svc, pcD = (a, b) => b > 0 ? Math.floor(100 * a / b) : 0;
  const svT = (h, list, labour) => list && list.length ? '<h3>' + h + '</h3>' + table([h.startsWith('By work') ? 'Work' : h.startsWith('By mechanic') ? 'Mechanic' : 'Advisor', 'Bills', 'Sales', 'Share'].concat(labour ? ['Labour'] : []),
    list.map(v => '<tr><td><b>' + esc(v.name) + '</b></td><td>' + v.bills + '</td><td><b>' + inr(v.sales) + '</b></td><td>' + pcD(v.sales, SV.sales) + '%</td>' + (labour ? '<td>' + inr(v.labour) + '</td>' : '') + '</tr>')) : '';
  const svc = SV ? '<h3>How the service sales came</h3><p class="mut">' + SV.bills + ' paid service bills' + (SV.free ? ' (' + SV.free + ' free services)' : '') + ' · parts ' + inr(SV.parts) + ' · labour ' + inr(SV.labour) +
    (SV.target > 0 ? ' · target ' + inr(SV.target) + (SV.reached ? ', reached on ' + dL(SV.reached) : SV.sales < SV.target ? ', ' + inr(SV.target - SV.sales) + ' to go' : '') : '') + '.</p>' +
    (SV.weeks && SV.weeks.length ? table(['Days', 'Bills', 'Sales', 'Total so far'], SV.weeks.map(w => '<tr><td>' + w.from + (w.to > w.from ? '-' + w.to : '') + ' ' + mL(r.month).split(' ')[0].slice(0, 3) + '</td><td>' + w.bills + '</td><td>' + inr(w.sales) +
      '</td><td><b' + (SV.target > 0 && w.total >= SV.target ? ' class="g"' : '') + '>' + inr(w.total) + '</b>' + (SV.target > 0 ? ' <span class="mut">' + pcD(w.total, SV.target) + '%</span>' : '') + '</td></tr>')) : '') +
    svT('By service advisor (who made the job card)', SV.adv, true) + svT('By mechanic', SV.mech, true) + svT('By work (the job card\'s service type)', SV.work, false) : '';
  const SAT = (x.kpis.find(k => k.key === 'satisfaction') || {}).sat, pcS = a => SAT && SAT.jobs > 0 ? (Math.floor(1000 * a / SAT.jobs) / 10) + '%' : '—';
  const sat = SAT ? '<h3>Customer satisfaction: no repeated complaints (from the job cards)</h3>' + table(['From the job cards of ' + mL(r.month), { t: 'Vehicles', n: 1 }, { t: 'Share', n: 1 }], [
      '<tr><td>Job cards completed (each a customer served)</td><td class="n">' + SAT.jobs + '</td><td class="n">100%</td></tr>',
      '<tr><td>Came back for a new job card within ' + SAT.days + ' days (a repeated complaint)</td><td class="n ' + (SAT.back ? 'o' : 'g') + '">' + SAT.back + '</td><td class="n">' + pcS(SAT.back) + '</td></tr>',
      '<tr><td><b>No repeated complaint</b></td><td class="n g"><b>' + Math.max(0, SAT.jobs - SAT.back) + '</b></td><td class="n g"><b>' + pcS(Math.max(0, SAT.jobs - SAT.back)) + '</b></td></tr>',
      '<tr><td>Repeat customers: came again for a new service (after ' + SAT.days + ' days, within 12 months)</td><td class="n">' + SAT.repeat + '</td><td></td></tr>']) +
    ((SAT.by_mech || []).length ? '<p class="mut">Vehicles back within ' + SAT.days + ' days, by the mechanic of the job: ' + SAT.by_mech.map(m => esc(m.name) + ' ' + m.back + ' of ' + m.jobs).join(', ') + '.</p>' : '') : '';
  const cb = d.comebacks && d.comebacks.length ? '<h3>Comebacks from the feedback calls</h3>' + table(['Vehicle', 'Completed', 'Called', 'Customer said'], d.comebacks.map(c =>
    '<tr><td><b>' + esc(c.vehicle) + '</b><div class="mut">job card #' + c.jc + '</div></td><td>' + dL(c.done) + '</td><td>' + (c.called ? dL(c.called) : '—') + '</td><td>Problem not solved' + (c.note ? ': ' + esc(c.note) : '') + '</td></tr>')) : '';
  let link = '';
  if (r.can_link && r.links && ['mechanic', 'advisor', 'pharma_staff'].includes(x.scheme)) {
    if (x.scheme === 'pharma_staff') {
      const have = new Set(((x.link && x.link.names) || []).map(n => n.toLowerCase()));
      link = '<h3>Billing link</h3><p class="mut">' + (x.counter ? 'Billing logins: the parts requests attended and the parts added on them count. Counter ' + x.counter.no + ' (' + esc(x.counter.brands) + ') is ' + esc(x.counter.people.join(' + ')) + ': its sales and order lines are the parts of its brands, whoever billed them.'
        : 'Billing logins: on no counter, so the bills, order lines, parts requests and parts added on them count.') + (x.link ? ' Now: <b>' + esc(x.link.name) + '</b> (' + (x.link.how === 'set' ? 'set by the owner' : 'matched by name') + ').' : ' Not linked.') + '</p>' +
        '<div class="lks">' + r.links.counter.map(n => '<label><input type="checkbox" value="' + esc(n.name) + '"' + (have.has(n.name.toLowerCase()) ? ' checked' : '') + '> ' + esc(n.name) + ' <span class="mut">' + n.bills + ' bills</span></label>').join('') + '</div>' +
        '<div class="acts"><button class="btn y s" id="lks">Save logins</button><button class="btn s" data-lk="auto">Match by name</button><button class="btn s" data-lk="none">Not in the billing</button></div>';
    } else {
      const kind = x.scheme === 'mechanic' ? 'mechanic' : 'adviser', cur = x.link && x.link.how === 'set' ? x.link.id : '';
      link = '<h3>Billing link</h3><p class="mut">' + (x.link ? 'Now: <b>' + esc(x.link.name) + '</b> (' + ({ set: 'set by the owner', phone: 'same phone number', name: 'matched by name' }[x.link.how] || '') + ').' : 'Not linked.') + '</p>' +
        '<div class="acts"><select id="lkid"><option value="">Pick the name in the billing</option>' + r.links[kind].map(p => '<option value="' + p.id + '"' + (p.id === cur ? ' selected' : '') + '>' + esc(p.name) + (p.status && p.status !== 'ACTIVE' && p.status !== 'BUSY' ? ' (' + esc(p.status.toLowerCase()) + ')' : '') + '</option>').join('') + '</select>' +
        '<button class="btn y s" id="lkset">Link</button><button class="btn s" data-lk="auto">Match by phone or name</button><button class="btn s" data-lk="none">Not in the billing</button></div>';
    }
  }
  modal('<div class="dh"><span class="av">' + esc(initials(x.name)) + '</span><div><h2>' + esc(x.name) + '</h2><small>' + esc(x.scheme_label) + incCtr(x) + ' · ' + mL(r.month) + (x.link ? ' · billing: ' + esc(x.link.name) : '') + (x.note ? ' · ' + esc(x.note) : '') + '</small></div>' +
    '<div class="dt"><b>' + inr(x.total) + '</b><small>of ' + inr(x.max) + (x.pace_total !== null && x.pace_total !== undefined ? ' · ' + inr(x.pace_total) + ' at this pace' : '') + '</small></div></div>' +
    incGate(x) + parts + att + svc + sat + stock + cmp + back + rep + jobs + cb + link +
    '<div class="mbtns"><a class="btn" href="' + exportUrl('incentives', { month: r.month, user_id: x.user_id }) + '">Excel</a><a class="btn y" href="' + pdfUrl('user:' + x.user_id) + '">PDF</a><button class="btn" onclick="closeModal()">Close</button></div>', true);
  const linkAct = data => act(null, async () => { toast((await api('incentive_link', Object.assign({ user_id: x.user_id }, data))).message); closeModal(); await incReload(); });
  $$('[data-lk]').forEach(b => b.onclick = () => linkAct({ kind: b.dataset.lk }));
  if ($('#lkset')) $('#lkset').onclick = () => { const v = +$('#lkid').value; if (!v) return toast('Pick a name', true); linkAct({ kind: x.scheme === 'mechanic' ? 'mechanic' : 'adviser', id: v }); };
  if ($('#lks')) $('#lks').onclick = () => { const names = $$('.lks input:checked').map(i => i.value); if (!names.length) return toast('Tick at least one login', true); linkAct({ kind: 'counter', names }); };
}

/* ---------- Reports ---------- */
PAGES.reports = async pg => {
  const r = await api('reports');
  const lm = (() => { const d = new Date(A.me.today + 'T12:00:00'); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); })();
  pg.innerHTML = pageTop('Reports', 'Email: ' + (r.mail_ready ? '<span class="g">ready</span>' : '<span class="r">not set up on the server</span>') + ' · to ' + esc(r.report_email || '(set in Settings)')) +
    '<div class="cards"><div class="card"><h3>Daily report</h3><p class="mut">Every day at the time in Settings: present, late, absent, no exit, needs check + Excel file.</p><button class="btn y" id="d1">Send today\'s now</button></div>' +
    '<div class="card"><h3>Absent alert</h3><p class="mut">Every morning: who has not come yet.</p></div>' +
    '<div class="card"><h3>Monthly report</h3><p class="mut">On the 1st for last month: salary, fines, incentives, attendance as Excel files.</p><button class="btn y" id="m1">Send ' + mL(lm) + ' now</button></div>' +
    '<div class="card"><h3>Download (Excel)</h3><div class="acts">' + [['attendance', 'Attendance'], ['salary', 'Salary'], ['fines', 'Fines'], ['incentives', 'Incentives']].map(([k, l]) => '<a class="btn s" href="' + exportUrl(k, { month: thisMonth() }) + '">' + l + '</a>').join('') + '</div><p class="mut">This month. Other months: open the page and use Export.</p></div></div>' +
    '<h3 style="margin-top:24px">Sent</h3>' + table(['Kind', 'For', 'To', 'Status', 'At'], r.sent.map(s => '<tr><td>' + esc(s.kind) + '</td><td>' + esc(s.for_date) + '</td><td>' + esc(s.sent_to) + '</td><td><span class="chip ' + (s.status === 'sent' ? 'g' : 'r') + '">' + esc(s.status) + '</span></td><td>' + esc(s.sent_at) + '</td></tr>'));
  $('#d1').onclick = e => act(e.target, async () => { toast((await api('send_report', { kind: 'daily' })).message); draw(); });
  $('#m1').onclick = e => act(e.target, async () => { toast((await api('send_report', { kind: 'monthly', month: lm })).message); draw(); });
};

/* ---------- GPS & security ---------- */
const SEC_RES = { blocked: ['r', 'Blocked'], check: ['o', 'Check'], ok: ['g', 'OK'] };
// Register face again on the shop screen (Sam 2 Dec): the new photo and the saved one side by side, to see who did it
const secPhotos = x => '<div class="ph2">' + (x.has_photo ? '<a target="_blank" href="' + API + '?a=photo&sec=' + x.id + '"><img loading="lazy" alt="" src="' + API + '?a=photo&sec=' + x.id + '"><span>New</span></a>' : '') +
  (x.has_saved ? '<a target="_blank" href="' + API + '?a=photo&sec=' + x.id + '&which=saved"><img loading="lazy" alt="" src="' + API + '?a=photo&sec=' + x.id + '&which=saved"><span>Saved</span></a>' : '') + '</div>';
PAGES.security = async (pg, arg) => {
  const m = arg.month || thisMonth();
  const r = await api('security', { month: m });
  const c = r.counts;
  pg.innerHTML = pageTop('GPS & security', 'Blocked tries and entries that need a look: far from shop, weak GPS, face not matching, no blink, face registered again', monthPicker('sm', m)) +
    '<div class="tiles"><div class="tile"><b class="r">' + (c.blocked || 0) + '</b><span>Blocked</span></div><div class="tile"><b class="o">' + (c.check || 0) + '</b><span>Allowed, check</span></div><div class="tile"><b>' + (c.face || 0) + '</b><span>Face not matching</span></div><div class="tile"><b>' + (c.blink || 0) + '</b><span>No blink</span></div><div class="tile"><b>' + (c.far || 0) + '</b><span>Away from shop</span></div></div>' +
    table(['When', 'Staff', 'What', 'Result', 'Distance', 'Photo', ''], r.rows.map(x =>
      '<tr><td>' + esc(x.at.slice(5, 16)) + '</td><td class="bold">' + esc(x.name) + '</td><td>' + esc(x.what) + ' <span class="mut">(' + esc(x.action) + ')</span></td>' +
      '<td><span class="chip ' + (SEC_RES[x.result] || SEC_RES.check)[0] + '">' + (SEC_RES[x.result] || [0, esc(x.result)])[1] + '</span></td><td>' + (x.distance !== null ? Math.round(x.distance) + ' m' : '—') + (x.map ? ' <a target="_blank" rel="noopener" href="' + x.map + '">map</a>' : '') + '</td>' +
      '<td>' + (x.again ? secPhotos(x) : x.has_photo ? '<a target="_blank" href="' + API + '?a=photo&sec=' + x.id + '">photo</a>' : '—') + '</td><td>' + (+x.reviewed ? '<span class="mut">seen</span>' : '<button class="btn s" data-rv="' + x.id + '">Seen</button>') + '</td></tr>'), { empty: 'Nothing this month' });
  $('#sm').onchange = e => go('security', { month: e.target.value });
  $$('[data-rv]').forEach(b => b.onclick = () => act(b, async () => { await api('security_review', { id: +b.dataset.rv }); b.outerHTML = '<span class="mut">seen</span>'; }));
};

/* ---------- Org chart ----------
 * Sam 3 Dec 16:55 IST: a flow diagram like the old app's org chart, "more professional, more clean" (Figma "Org chart (3 Dec)",
 * OK'd 17:15 IST). Directors on top, then the managers and HR, then each one's teams; a Supervisor (Staff > Edit > Role) is a
 * card of their own with their team under them. Click a name: mark today, see attendance, edit. Phone: a list that opens. */
const OCT = { workshop: ['Workshop', '#EA580C', '#FFF1E7', '#F9CDAE'], pharma: ['Bike Pharma', '#2563EB', '#EEF3FF', '#C7D6FB'], motolab: ['Moto Lab', '#7C3AED', '#F3EEFF', '#DACBFA'],
  office: ['Office', '#0F766E', '#E6F4F1', '#B4DDD5'], '': ['', '#4B5563', '#F3F4F6', '#E5E7EB'] };
const OCS = { in: '#16A34A', late: '#F59E0B', absent: '#DC2626', leave: '#DC2626', off: '#3B82F6', wait: '#C4C9D0' };
const OCM = { W: 176, G: 14, V: 46, P: 24, HB: 40, HR: 42 };   // card width, gap, level gap, padding, box head, box row
const OCPHONE = '(max-width: 860px)';
const ocTeam = k => OCT[k] || OCT[''];
const ocRole = p => p.role + (p.extra && p.extra.length ? ' · ' + p.extra.join(', ') : '');
const ocT = t => t ? (parseInt(t, 10) >= 12 ? t12(t) : t12(t).replace(/ AM$/, '')) : '—';   // 9:41, but 2:29 PM
function ocTime(p) {   // right side of a row: [text, colour]
  return { in: [ocT(p.time), '#6B7280'], late: [ocT(p.time), '#C2410C'], absent: ['Absent', '#DC2626'], leave: ['Leave', '#DC2626'], off: ['Off', '#2563EB'] }[p.st] || ['—', '#9CA3AF'];
}
const ocSt = p => ({ in: 'in at ' + t12(p.time), late: 'late, in at ' + t12(p.time), absent: 'absent today', leave: 'on leave today', off: 'week off today' }[p.st] || 'not in yet');

PAGES.org = async pg => {
  const r = await api('org');
  A.oc = { r, people: {}, hits: [], hi: 0, q: '' };
  if (!A.ocOpen) { A.ocOpen = new Set(); A.ocMore = new Set(); }
  const walk = c => { if (c.uid && c.me) A.oc.people[c.uid] = c.me; (c.cards || []).forEach(walk); (c.boxes || []).forEach(b => b.people.forEach(p => A.oc.people[p.uid] = p)); };
  walk(r);
  const phone = matchMedia(OCPHONE).matches;
  const team = Object.entries(OCT).filter(([k]) => k).map(([, t]) => '<span><u style="background:' + t[1] + '"></u>' + t[0] + '</span>').join('');
  const today = [['in', 'In'], ['late', 'Late'], ['absent', 'Absent / leave'], ['off', 'Week off']].map(([k, l]) => '<span><u style="background:' + OCS[k] + '"></u>' + l + '</span>').join('');
  pg.innerHTML = pageTop('Org chart', phone ? r.total + ' staff · tap a manager to open the team, a name to mark today' : 'Who reports to whom · ' + r.total + ' staff · click a name to mark today',
    '<label class="oc-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="ocq" placeholder="Find a person" autocomplete="off"></label>' +
    '<span class="oc-zg"><button id="oczm" title="Smaller">−</button><b id="ocz">100%</b><button id="oczp" title="Bigger">+</button><button id="ocfit">Fit</button></span>' +
    '<button class="btn" id="ocpng">' + ic('download') + 'PNG</button><button class="btn y" id="ocpr">' + ic('print') + 'Print</button>') +
    '<div class="oc-lg">' + (phone ? '' : team + '<i></i><span class="mut">Today</span>') + today + (phone ? '' : '<span class="oc-tip">Click a name: mark today, see attendance, edit</span>') + '</div>' +
    '<div class="oc-v" id="ocv"></div>';
  $('#ocpng').onclick = e => act(e.currentTarget, ocPng);
  $('#ocpr').onclick = ocPrint;
  $('#ocq').oninput = e => { clearTimeout(A.oc.qt); A.oc.qt = setTimeout(() => ocFind(e.target.value), 200); };
  $('#ocq').onkeydown = e => { if (e.key === 'Enter' && A.oc.hits.length) { A.oc.hi = (A.oc.hi + 1) % A.oc.hits.length; ocShowHit(); } };
  $('#oczm').onclick = () => ocZoom(A.ocz - 0.1);
  $('#oczp').onclick = () => ocZoom(A.ocz + 0.1);
  $('#ocfit').onclick = () => ocZoom(ocFitZ());
  if (!A.ocMq) { A.ocMq = matchMedia(OCPHONE); A.ocMq.addEventListener('change', () => { if (A.page === 'org' && A.me && !A.ocPrinting && !matchMedia('print').matches) draw(); }); }
  ocDraw();
};

function ocDraw() {
  const v = $('#ocv'), r = A.oc.r;
  ocMenuClose();
  if (matchMedia(OCPHONE).matches) { v.className = 'oc-v ph'; v.innerHTML = ocPhone(r); A.oc.L = ocLayout(r); ocBind(v); return; }
  const L = A.oc.L = ocLayout(r);
  v.className = 'oc-v';
  v.innerHTML = '<div class="oc-s" id="ocs">' + ocHtml(L) + '</div>';
  ocBind(v);
  if (!A.ocz) A.ocz = ocFitZ();
  ocZoom(A.ocz);
  // drag the empty canvas to move around
  v.onpointerdown = e => {
    if (e.button !== 0 || e.target.closest('.oc-r,.oc-card.click')) return;
    const sx = e.clientX, sy = e.clientY, l = v.scrollLeft, t = v.scrollTop;
    const mv = ev => { v.scrollLeft = l - (ev.clientX - sx); v.scrollTop = t - (ev.clientY - sy); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); v.classList.remove('drag'); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up); v.classList.add('drag');
  };
  v.onscroll = ocMenuClose;
}
function ocBind(v) {
  $$('.oc-r[data-ou]', v).forEach(e => e.onclick = ev => { ev.stopPropagation(); ocMenu(+e.dataset.ou, e); });
  $$('.oc-card.click', v).forEach(e => e.onclick = ev => { ev.stopPropagation(); ocMenu(+e.dataset.ou, e); });
  $$('[data-tog]', v).forEach(e => e.onclick = () => { const id = e.dataset.tog; A.ocOpen.has(id) ? A.ocOpen.delete(id) : A.ocOpen.add(id); ocDraw(); });
  $$('[data-more]', v).forEach(e => e.onclick = () => { A.ocMore.add(e.dataset.more); ocDraw(); });
}

/* the tree, left to right: each card over the middle of its children (cards and team boxes) */
function ocLayout(r) {
  const { W, G, V, P, HB, HR } = OCM, nodes = [], links = [];
  const nd = r.directors.length || 1;
  r.dw = Math.round(Math.min(240, Math.max(150, 54 + Math.max(5, ...r.directors.map(p => p.name.length)) * 8.4)));
  const root = { type: 'dir', d: r, kids: [], w: Math.max(220, nd * r.dw + (nd - 1) * 21 + 40), h: 88 };
  const add = (n, c) => {
    c.cards.forEach(k => { const m = { type: 'card', d: k, kids: [], w: W, h: k.badge ? 149 : 138 }; n.kids.push(m); add(m, k); });
    c.boxes.forEach(b => n.kids.push({ type: 'box', d: b, kids: [], w: W, h: HB + b.people.length * HR + 2, key: (c.id || 'dir') + '|' + b.title }));
  };
  add(root, r);
  const span = n => { n.kids.forEach(span); n.ks = n.kids.reduce((s, k) => s + k.sp, 0) + G * Math.max(0, n.kids.length - 1); n.sp = Math.max(n.w, n.ks); };
  span(root);
  const place = (n, x0, y) => {
    n.y = y;
    let cx = x0 + (n.sp - n.ks) / 2;
    n.kids.forEach(k => { place(k, cx, y + n.h + V); cx += k.sp + G; });
    if (n.kids.length) { const a = n.kids[0], b = n.kids[n.kids.length - 1]; n.x = Math.round((a.x + a.w / 2 + b.x + b.w / 2) / 2 - n.w / 2); }
    else n.x = Math.round(x0 + (n.sp - n.w) / 2);
    nodes.push(n);
    n.kids.forEach(k => links.push([n.x + n.w / 2, n.y + n.h, k.x + k.w / 2, k.y]));
  };
  place(root, P, P);
  let H = 0; nodes.forEach(n => { H = Math.max(H, n.y + n.h); });
  return { nodes: nodes.reverse(), links, W: Math.round(root.sp + 2 * P), H: H + P };
}
function ocPath(x1, y1, x2, y2) {
  if (Math.abs(x2 - x1) < 1) return 'M' + x1 + ' ' + y1 + 'V' + y2;
  const m = y1 + (y2 - y1) / 2, r = Math.min(8, Math.abs(x2 - x1) / 2), s = x2 > x1 ? 1 : -1;
  return 'M' + x1 + ' ' + y1 + 'V' + (m - r) + 'Q' + x1 + ' ' + m + ' ' + (x1 + s * r) + ' ' + m + 'H' + (x2 - s * r) + 'Q' + x2 + ' ' + m + ' ' + x2 + ' ' + (m + r) + 'V' + y2;
}
const ocAttr = s => esc(String(s || '').toLowerCase());
const ocDp = (p, w) => '<span class="oc-dp" data-name="' + ocAttr(p.name) + '"' + (w ? ' style="width:' + w + 'px"' : '') + '><i>' + esc(p.ini) + '</i><span><b>' + esc(p.name) + '</b><em>Director</em></span></span>';
function ocRow(p) {
  const [tx, tc] = ocTime(p);
  return '<div class="oc-r" data-ou="' + p.uid + '" data-name="' + ocAttr(p.name) + '"><i class="oc-av s">' + esc(p.ini) + '<s style="background:' + OCS[p.st] + '"></s></i>' +
    '<span><b>' + esc(p.name) + '</b><small>' + esc(ocRole(p)) + '</small></span><em style="color:' + tc + '">' + esc(tx) + '</em></div>';
}
function ocHtml(L) {
  const pos = n => 'left:' + n.x + 'px;top:' + n.y + 'px;width:' + n.w + 'px;height:' + n.h + 'px';
  const col = t => ';--c:' + t[1] + ';--t:' + t[2] + ';--b:' + t[3];
  return '<div class="oc-c" style="width:' + L.W + 'px;height:' + L.H + 'px"><svg class="oc-l" width="' + L.W + '" height="' + L.H + '" aria-hidden="true">' +
    L.links.map(l => '<path d="' + ocPath.apply(null, l) + '"/>').join('') + L.links.map(l => '<circle cx="' + l[2] + '" cy="' + l[3] + '" r="3.5"/>').join('') + '</svg>' +
    L.nodes.map(n => {
      if (n.type === 'dir') {
        const ds = n.d.directors.length ? n.d.directors : [{ name: 'Owner', ini: 'O' }];
        return '<div class="oc-dir" style="' + pos(n) + '"><small>DIRECTORS</small><div>' + ds.map(p => ocDp(p, n.d.dw)).join('<u></u>') + '</div></div>';
      }
      if (n.type === 'card') {
        const c = n.d, t = ocTeam(c.team);
        return '<div class="oc-card' + (c.badge ? ' lead' : '') + (c.uid && c.me ? ' click' : '') + '"' + (c.uid ? ' data-ou="' + c.uid + '"' : '') + ' data-name="' + ocAttr(c.name) + '" style="' + pos(n) + col(t) + '">' +
          (c.badge ? '<span class="oc-badge">' + esc(c.badge) + '</span>' : '') + '<i class="oc-av">' + esc(c.ini) + '</i><b>' + esc(c.name) + '</b><span class="oc-role">' + esc(c.role) + '</span>' +
          '<span class="oc-stat"><em>' + c.staff + ' staff</em><span><u></u>' + c.in + ' in today</span></span></div>';
      }
      const b = n.d, t = ocTeam(b.team);
      return '<div class="oc-box" style="' + pos(n) + col(t) + '"><div class="oc-bh"><u></u><b>' + esc(b.title) + '</b><em>' + b.people.length + '</em></div>' + b.people.map(ocRow).join('') + '</div>';
    }).join('') + '</div>';
}

/* phone: a list that opens (the Figma's phone frame) */
function ocPhone(r) {
  const q = A.oc.q;
  const hit = s => q.length > 1 && String(s).toLowerCase().includes(q);
  const has = c => hit(c.name) || c.cards.some(has) || c.boxes.some(b => b.people.some(p => hit(p.name)));
  const box = (b, many, pid) => {
    const key = pid + '|' + b.title, all = A.ocMore.has(key) || q.length > 1, list = all ? b.people : b.people.slice(0, 5), t = ocTeam(b.team);
    return '<div class="ocp-it"><div class="oc-box ocp-box" style="--c:' + t[1] + ';--t:' + t[2] + ';--b:' + t[3] + '">' + (many ? '<div class="oc-bh"><u></u><b>' + esc(b.title) + '</b><em>' + b.people.length + '</em></div>' : '') +
      list.map(ocRow).join('') + (list.length < b.people.length ? '<button class="ocp-more" data-more="' + esc(key) + '">' + (b.people.length - list.length) + ' more <s></s></button>' : '') + '</div></div>';
  };
  const card = c => {
    const t = ocTeam(c.team), open = A.ocOpen.has(c.id) || (q.length > 1 && has(c)), kids = c.cards.length + c.boxes.length;
    return '<div class="ocp-it"><div class="ocp-card' + (c.badge ? ' lead' : '') + '"' + (kids ? ' data-tog="' + esc(c.id) + '"' : '') + ' data-name="' + ocAttr(c.name) + '" style="--c:' + t[1] + ';--t:' + t[2] + ';--b:' + t[3] + '">' +
      '<i class="oc-av">' + esc(c.ini) + '</i><span>' + (c.badge ? '<em class="oc-badge">' + esc(c.badge) + '</em>' : '') + '<b>' + esc(c.name) + '</b><small class="oc-role">' + esc(c.role) + '</small>' +
      '<small>' + c.staff + ' staff · ' + c.in + ' in today</small></span>' + (kids ? '<s class="ocp-ch' + (open ? ' o' : '') + '"></s>' : '') + '</div>' +
      (open && kids ? '<div class="ocp-kids">' + c.cards.map(card).join('') + c.boxes.map(b => box(b, c.boxes.length > 1, c.id)).join('') + '</div>' : '') + '</div>';
  };
  const ds = r.directors.length ? r.directors : [{ name: 'Owner', ini: 'O' }];
  return '<div class="oc-dir ocp-dir"><small>DIRECTORS</small><div>' + ds.map(p => ocDp(p)).join('<u></u>') + '</div></div>' +
    '<div class="ocp-tree">' + r.cards.map(card).join('') + r.boxes.map(b => box(b, true, 'dir')).join('') + '</div>';
}

function ocFitZ() { const v = $('#ocv'); return v && A.oc.L ? Math.max(0.3, Math.min(1, (v.clientWidth - 4) / A.oc.L.W)) : 1; }
function ocZoom(z) {
  A.ocz = Math.max(0.3, Math.min(1.6, Math.round(z * 100) / 100));
  const s = $('#ocs'), L = A.oc && A.oc.L;
  if ($('#ocz')) $('#ocz').textContent = Math.round(A.ocz * 100) + '%';
  if (!s || !L) return;
  s.style.width = Math.round(L.W * A.ocz) + 'px'; s.style.height = Math.round(L.H * A.ocz) + 'px';
  $('.oc-c', s).style.transform = 'scale(' + A.ocz + ')';
}
function ocFind(q) {
  A.oc.q = q.trim().toLowerCase(); A.oc.hi = 0;
  if (matchMedia(OCPHONE).matches) ocDraw();
  $$('.oc-hit').forEach(e => e.classList.remove('oc-hit'));
  A.oc.hits = A.oc.q.length > 1 ? $$('#ocv [data-name]').filter(e => e.dataset.name.includes(A.oc.q)) : [];
  A.oc.hits.forEach(e => e.classList.add('oc-hit'));
  if (A.oc.q.length > 1 && !A.oc.hits.length) toast('Nobody with "' + q.trim() + '" in the name', true);
  ocShowHit();
}
function ocShowHit() { const e = A.oc.hits[A.oc.hi]; if (e) e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' }); }

/* click a name: Mark today, See attendance, Edit staff */
function ocMenu(uid, el) {
  const p = A.oc.people[uid];
  ocMenuClose();
  if (!p) return;
  const m = document.createElement('div');
  m.id = 'ocm'; m.className = 'oc-menu';
  m.innerHTML = '<b>' + esc(p.name) + '</b><small>' + esc(ocRole(p)) + ' · ' + esc(ocSt(p)) + '</small>' +
    '<button data-m="mark">Mark today</button><button data-m="att">See attendance</button><button data-m="edit">' + (A.me.admin.full ? 'Edit staff' : 'More') + '</button>';
  document.body.appendChild(m);
  el.classList.add('sel'); A.oc.sel = el;
  if (matchMedia(OCPHONE).matches) m.classList.add('sheet');
  else {
    const b = el.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
    let x = b.right + 10; if (x + w > innerWidth - 8) x = Math.max(8, b.left - w - 10);
    m.style.left = x + 'px'; m.style.top = Math.max(8, Math.min(b.top - 6, innerHeight - h - 8)) + 'px';
  }
  m.onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; ocMenuClose(); ocDo(b.dataset.m, p); };
  setTimeout(() => { document.addEventListener('pointerdown', ocOutside, true); document.addEventListener('keydown', ocEsc); }, 0);
}
function ocOutside(e) { if (!e.target.closest('#ocm')) ocMenuClose(); }
function ocEsc(e) { if (e.key === 'Escape') ocMenuClose(); }
function ocMenuClose() {
  const m = $('#ocm'); if (m) m.remove();
  if (A.oc && A.oc.sel) { A.oc.sel.classList.remove('sel'); A.oc.sel = null; }
  document.removeEventListener('pointerdown', ocOutside, true); document.removeEventListener('keydown', ocEsc);
}
async function ocDo(what, p) {
  if (what === 'att') return go('attendance', { user_id: p.uid, from: A.me.today.slice(0, 8) + '01', to: A.me.today });
  try { if (!A.cache.staff || !A.cache.staff.org_roles) A.cache.staff = await api('staff', {}); } catch (e) { return toast(e.message, true); }
  if (what === 'mark') return dayModal(p.uid, A.me.today, p.att, { name: p.name, status: p.st === 'leave' ? 'leave' : p.st === 'absent' && p.att ? 'absent' : 'present', photo: p.photo, exit_photo: false });
  const x = A.cache.staff.rows.find(s => s.id === p.uid);
  if (!x) return toast('This person is not in your staff list', true);
  staffForm(x, () => go('org'));
}

/* ↓ PNG: the same chart drawn on a picture (2x sharp) */
async function ocPng() {
  const L = A.oc.L || ocLayout(A.oc.r), r = A.oc.r, head = 66;
  const s = L.W * 2 > 16000 || (L.H + head) * 2 > 16000 ? 1 : 2;
  const cv = document.createElement('canvas'); cv.width = L.W * s; cv.height = (L.H + head) * s;
  const c = cv.getContext('2d'); c.scale(s, s);
  const F = (w, px) => w + ' ' + px + 'px Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  const rr = (x, y, w, h, rad) => { c.beginPath(); c.moveTo(x + rad, y); c.arcTo(x + w, y, x + w, y + h, rad); c.arcTo(x + w, y + h, x, y + h, rad); c.arcTo(x, y + h, x, y, rad); c.arcTo(x, y, x + w, y, rad); c.closePath(); };
  const tx = (t, x, y, max, font, col, al) => {
    c.font = font; c.fillStyle = col; c.textAlign = al || 'left'; t = String(t);
    if (c.measureText(t).width > max) { while (t.length > 1 && c.measureText(t + '…').width > max) t = t.slice(0, -1); t += '…'; }
    c.fillText(t, x, y); c.textAlign = 'left';
  };
  const dot = (x, y, rad, col) => { c.beginPath(); c.arc(x, y, rad, 0, Math.PI * 2); c.fillStyle = col; c.fill(); };
  c.fillStyle = '#FAFAFA'; c.fillRect(0, 0, L.W, L.H + head);
  tx('Bike Surgeon · Org chart', 24, 34, L.W - 48, F(800, 20), '#111');
  tx(dL(r.date) + ' · ' + r.total + ' staff · ' + r.in_today + ' in today', 24, 54, L.W - 48, F(500, 12), '#6B7280');
  c.translate(0, head);
  c.strokeStyle = '#C9CED6'; c.lineWidth = 1.5;
  L.links.forEach(l => c.stroke(new Path2D(ocPath.apply(null, l))));
  L.links.forEach(l => { c.beginPath(); c.arc(l[2], l[3], 3.5, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.stroke(); });
  L.nodes.forEach(n => {
    const { x, y, w, h } = n;
    if (n.type === 'dir') {
      rr(x, y, w, h, 12); c.fillStyle = '#111'; c.fill();
      tx('D I R E C T O R S', x + w / 2, y + 22, w, F(800, 10), '#F9C21A', 'center');
      const ds = r.directors.length ? r.directors : [{ name: 'Owner', ini: 'O' }], each = (w - 40 - (ds.length - 1) * 21) / ds.length;
      ds.forEach((p, i) => {
        const px = x + 20 + i * (each + 21);
        if (i) { c.fillStyle = '#3A3A3A'; c.fillRect(px - 11, y + 38, 1, 34); }
        dot(px + 19, y + 55, 19, '#F9C21A'); tx(p.ini, px + 19, y + 60, 34, F(800, 13), '#111', 'center');
        tx(p.name, px + 46, y + 53, each - 48, F(700, 15), '#fff'); tx('Director', px + 46, y + 70, each - 48, F(500, 12), '#9CA3AF');
      });
      return;
    }
    const d = n.d, t = ocTeam(d.team);
    if (n.type === 'card') {
      const lead = !!d.badge;
      c.save(); rr(x, y, w, h, 12); c.fillStyle = lead ? t[2] : '#fff'; c.fill(); c.clip();
      if (!lead) { c.fillStyle = t[1]; c.fillRect(x, y, w, 3); }
      c.restore(); rr(x + .5, y + .5, w - 1, h - 1, 12); c.strokeStyle = lead ? t[3] : '#E5E7EB'; c.lineWidth = 1; c.stroke();
      let ay = y + 36;
      if (lead) { c.font = F(800, 10); const bw = c.measureText(d.badge).width + 16; rr(x + w / 2 - bw / 2, y + 12, bw, 18, 9); c.fillStyle = '#fff'; c.fill(); tx(d.badge, x + w / 2, y + 25, w, F(800, 10), t[1], 'center'); ay = y + 53; }
      const ar = lead ? 17 : 20;
      dot(x + w / 2, ay, ar, lead ? '#fff' : t[2]); tx(d.ini, x + w / 2, ay + 5, ar * 2, F(800, 14), t[1], 'center');
      const ny = lead ? y + 91 : y + 77;
      tx(d.name, x + w / 2, ny, w - 20, F(700, 15), '#111', 'center');
      tx(d.role, x + w / 2, ny + 17, w - 16, F(600, 12), t[1], 'center');
      const a = d.staff + ' staff', b2 = d.in + ' in today';
      c.font = F(700, 12); const aw = c.measureText(a).width + 16; c.font = F(500, 12); const bw2 = c.measureText(b2).width + 14;
      const sx = x + w / 2 - (aw + 8 + bw2) / 2, sy = ny + 27;
      rr(sx, sy, aw, 22, 11); c.fillStyle = lead ? '#fff' : '#F3F4F6'; c.fill(); tx(a, sx + 8, sy + 15, aw, F(700, 12), '#374151');
      dot(sx + aw + 12, sy + 11, 3.5, '#16A34A'); tx(b2, sx + aw + 19, sy + 15, bw2, F(500, 12), '#6B7280');
      c.lineWidth = 1.5; c.strokeStyle = '#C9CED6';
      return;
    }
    c.save(); rr(x, y, w, h, 12); c.fillStyle = '#fff'; c.fill(); c.clip(); c.fillStyle = t[2]; c.fillRect(x, y, w, OCM.HB); c.restore();
    rr(x + .5, y + .5, w - 1, h - 1, 12); c.strokeStyle = '#E5E7EB'; c.lineWidth = 1; c.stroke();
    dot(x + 16, y + 20, 4, t[1]); tx(d.title, x + 27, y + 25, w - 70, F(700, 13), '#111');
    const cn = String(d.people.length); c.font = F(700, 11); const cw = Math.max(22, c.measureText(cn).width + 12);
    rr(x + w - 12 - cw, y + 11, cw, 18, 9); c.fillStyle = '#fff'; c.fill(); tx(cn, x + w - 12 - cw / 2, y + 24, cw, F(700, 11), t[1], 'center');
    d.people.forEach((p, i) => {
      const ry = y + OCM.HB + i * OCM.HR;
      c.fillStyle = '#F0F0F0'; c.fillRect(x + 1, ry, w - 2, 1);
      dot(x + 25, ry + 21, 13, t[2]); tx(p.ini, x + 25, ry + 25, 24, F(800, 10), t[1], 'center');
      dot(x + 34, ry + 30, 5.5, '#fff'); dot(x + 34, ry + 30, 4, OCS[p.st]);
      const [tt, tc] = ocTime(p); c.font = F(600, 12); const tw = c.measureText(tt).width;
      tx(tt, x + w - 12, ry + 25, 70, F(600, 12), tc, 'right');
      tx(p.name, x + 46, ry + 19, w - 62 - tw, F(600, 13), '#111');
      tx(ocRole(p), x + 46, ry + 33, w - 62 - tw, F(500, 11), '#6B7280');
    });
    c.lineWidth = 1.5; c.strokeStyle = '#C9CED6';
  });
  const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
  if (!blob) throw new Error('The picture could not be made');
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'Org chart ' + r.date + '.png';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Org chart picture saved');
}

/* Print: the whole chart on one landscape page (big charts get small; below 35% it goes on more pages) */
function ocPrint() {
  ocMenuClose();
  if (matchMedia(OCPHONE).matches || !A.oc.L) return window.print();
  const L = A.oc.L, old = A.ocz, v = $('#ocv');
  ocZoom(Math.max(0.35, Math.min(1, 1050 / L.W, 640 / L.H)));
  document.body.classList.add('oc-print'); A.ocPrinting = true;
  if (A.dark) document.documentElement.dataset.theme = 'light';
  const done = () => { document.body.classList.remove('oc-print'); A.ocPrinting = false; if (A.dark) document.documentElement.dataset.theme = 'dark'; ocZoom(old); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  v.scrollLeft = 0; v.scrollTop = 0;
  setTimeout(() => window.print(), 60);
}

/* ---------- Admin users ---------- */
PAGES.admins = async pg => {
  const r = await api('admins');
  pg.innerHTML = pageTop('Admin users', 'Logins for this panel. Managers see only their team and never salary.', '<button class="btn y" id="na">+ New login</button>') +
    table(['Name', 'Login', 'Role', 'Last login', 'Status', ''], r.rows.map(x =>
      '<tr><td class="bold">' + esc(x.name) + '</td><td>' + esc(x.email) + '<div class="mut">' + esc(x.phone) + '</div></td><td>' + esc(x.role_label) + '</td><td>' + esc(x.last_login || '—') + '</td>' +
      '<td>' + (+x.is_active ? (x.no_password ? '<span class="chip o">No password yet</span>' : '<span class="chip g">Active</span>') : '<span class="chip">Off</span>') + '</td><td><button class="btn s" data-a="' + x.id + '">Edit</button></td></tr>'));
  const form = x => {
    modal('<h2>' + (x ? 'Edit ' + esc(x.name) : 'New login') + '</h2><form id="af" class="form"><div><label>Name</label><input name="name" value="' + esc(x?.name) + '" required></div><div><label>Email (login)</label><input name="email" value="' + esc(x?.email) + '" required></div>' +
      '<div><label>Mobile (also login)</label><input name="phone" value="' + esc(x?.phone) + '"></div><div><label>Role</label><select name="role">' + Object.entries(r.roles).map(([k, l]) => '<option value="' + k + '"' + (x?.role === k ? ' selected' : '') + '>' + esc(l) + '</option>').join('') + '</select></div>' +
      '<div><label>' + (x ? 'New password (empty = keep)' : 'Password') + '</label><input name="password" type="password" minlength="8" ' + (x ? '' : 'required') + '></div>' +
      '<div><label><input type="checkbox" name="is_active" ' + (!x || +x.is_active ? 'checked' : '') + '> Active</label></div>' +
      '<div class="full hint">Owner / Admin / HR see everything incl. salary. A manager role sees only its department.</div>' +
      '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Save</button></div></form>');
    $('#af').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { await api('admin_save', { id: x?.id || 0, ...formData(e.target) }); closeModal(); toast('Saved'); draw(); }); };
  };
  $('#na').onclick = () => form(null);
  $$('[data-a]').forEach(b => b.onclick = () => form(r.rows.find(x => x.id == b.dataset.a)));
};

/* ---------- Settings ---------- */
PAGES.settings = async pg => {
  const r = await api('settings');
  const s = r.settings;
  const F = (k, l, hint = '', type = 'text') => '<div><label>' + l + '</label><input name="' + k + '" type="' + type + '" value="' + esc(s[k]) + '">' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
  pg.innerHTML = pageTop('Settings', 'Billing link: ' + (r.billing_ok ? '<span class="g">connected</span>' : '<span class="r">not connected</span>') + ' · Email: ' + (r.mail_ready ? '<span class="g">ready</span>' : '<span class="r">not set up</span>')) +
    '<form id="stf" class="form" style="max-width:820px">' +
    '<div class="full"><h3>Shop location</h3></div>' + F('office_latitude', 'Latitude') + F('office_longitude', 'Longitude') +
    F('office_radius', 'Shop radius (m)', 'Inside this = at shop') + F('block_distance', 'Block entry beyond (m)', 'Between radius and this: allowed, but you must check it') +
    '<div class="full"><label>Shop internet IPs</label><input name="shop_ips" value="' + esc(s.shop_ips) + '"><div class="hint">On the shop Wi-Fi, GPS is not needed. Your IP right now: <b>' + esc(r.your_ip) + '</b> <button type="button" class="btn s" id="addip">Add my IP</button> (only press this while on the shop Wi-Fi)</div></div>' +
    '<div class="full"><h3>Face + phone</h3></div>' + F('face_threshold', 'Face strictness (0.35–0.50)', 'Lower = stricter. 0.50 is good. The face must also be nearer to the tapped staff than to every other staff, so one staff cannot mark for another.') +
    '<div><label>Blink check</label><select name="blink_check"><option value="1"' + (s.blink_check === '1' ? ' selected' : '') + '>On</option><option value="0"' + (s.blink_check === '0' ? ' selected' : '') + '>Off</option></select></div>' +
    '<div><label>One phone per staff</label><select name="one_phone"><option value="1"' + (s.one_phone === '1' ? ' selected' : '') + '>On</option><option value="0"' + (s.one_phone === '0' ? ' selected' : '') + '>Off</option></select></div>' +
    F('offline_hours', 'Offline entry allowed (hours)', 'No internet: phone saves and sends later') +
    '<div class="full"><h3>Late rules (from each shift start)</h3></div>' + F('grace_minutes', 'Grace minutes') + F('late_free', 'Free lates a month') +
    F('late_pcts', 'Late fine % (3rd, 4th, ...)', 'After the list = 100% of a day') + '<div class="hint full">After start + 75 min: flat 50%. After start + 3 h 15 min: half day. (Old app: 11:15 and 1:15 for a 10 AM shift.)</div>' +
    '<div class="full"><h3>Incentives</h3></div>' + F('inc_att_gate', 'Whole-month cut below attendance %', '0 = off: each part pays what it reached, and attendance is its own part (25 of 26 days). Above 0: present on fewer than this % of the working days (of 26) = no incentive at all that month (90 = 24 days).') +
    '<div><label>Customer feedback calls are real</label><select name="inc_feedback_real"><option value="0"' + (s.inc_feedback_real !== '1' ? ' selected' : '') + '>No: no rating incentive</option><option value="1"' + (s.inc_feedback_real === '1' ? ' selected' : '') + '>Yes: pay the rating parts</option></select><div class="hint">Now the calls in the billing are logged seconds apart, 1 minute each, all 5 stars: not real calls. Switch on once real calls are made.</div></div>' +
    F('inc_svc_target', 'Service manager: monthly target ₹', 'Paid service (job card) bills of the month, parts + labour, as the Sales Report. Empty = not set.') + F('inc_svc_amount', 'Service manager: incentive at 100% of the target ₹', 'The sheet: ₹5,000. 90–99% of the target pays half, below 90% ₹0. Empty = not set.') +
    F('inc_ml_start', 'Moto Lab: the sales incentive starts at ₹', 'The Moto Lab paid bills of the month with GST, as the Sales Report. 500000 = at the ₹5 lakh target: manager ₹5,000, sales executive ₹4,000, then +₹1,000 for every full ₹50,000 more. 600000 = from ₹6 lakh.') +
    '<div class="full"><h3>Reports</h3></div>' + F('report_email', 'Report email(s)', 'Comma separated') + F('absent_alert_time', 'Absent alert at', '', 'time') + F('daily_report_time', 'Daily report at', '', 'time') +
    '<div class="full mbtns"><button class="btn y">Save settings</button></div></form>';
  $('#addip').onclick = () => { const i = $('[name=shop_ips]'); const l = i.value.split(',').map(x => x.trim()).filter(Boolean); if (!l.includes(r.your_ip)) l.push(r.your_ip); i.value = l.join(', '); };
  $('#stf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { toast((await api('settings_save', { settings: formData(e.target) })).message); }); };
};

async function boot() {
  A.dark = document.documentElement.dataset.theme === 'dark';
  try { A.me = await api('me'); } catch (e) { A.me = null; }
  A.emb = !!(window.bsEmb && A.me && A.me.admin && A.me.admin.gate);
  document.documentElement.classList.toggle('emb', A.emb);
  if (A.emb && A.dark) { A.dark = false; document.documentElement.dataset.theme = 'light'; }   // the panel is light; the choice stays for later
  const h = location.hash.slice(1);
  if (h && PAGES[h]) A.page = h;
  if (A.me) api('today', {}).then(r => { A.waiting = r.waiting; navBadge(); }).catch(() => {});
  draw();
}
boot();
