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

/* ---------- menu ---------- */
function menu() {
  const me = A.me.admin, l = [['today', 'Today'], ['staff', 'Staff'], ['weekoff', 'Week off & shifts'], ['requests', 'Requests'], ['attendance', 'Attendance'], ['fines', 'Fines']];
  if (me.money) l.push(['salary', 'Salary']);
  if (me.full || me.mgr_dept) l.push(['incentives', 'Incentives']);
  if (me.full) l.push(['reports', 'Reports']);
  l.push(['security', 'GPS & security'], ['org', 'Org chart']);
  if (me.boss) l.push(['admins', 'Admin users'], ['settings', 'Settings']);
  return l;
}
const PAGES = {};
function draw() {
  const root = $('#root');
  if (!A.me) return drawLogin(root);
  const items = menu();
  if (!items.some(i => i[0] === A.page)) A.page = 'today';
  root.innerHTML = '<div class="shell"><aside id="side"><div class="brand"><img src="../logo.svg" alt="Bike Surgeon"></div>' +
    items.map(([k, l]) => '<button class="m' + (A.page === k ? ' on' : '') + '" data-p="' + k + '">' + l + (k === 'requests' && A.waiting ? ' <span class="chip y">' + A.waiting + '</span>' : '') + '</button>').join('') +
    '<div class="me"><b>' + esc(A.me.admin.name) + '</b>' + esc(A.me.admin.role_label) + '<br><button id="mypw">My password</button><button id="out">Logout</button></div></aside>' +
    '<main><button class="btn menu-btn" id="mb">☰ Menu</button><div id="page"></div></main></div>';
  $$('[data-p]').forEach(b => b.onclick = () => go(b.dataset.p));
  $('#mb').onclick = () => $('#side').classList.toggle('open');
  $('#out').onclick = async () => { try { await api('logout'); } catch (e) {} A.me = null; draw(); };
  $('#mypw').onclick = myPassword;
  const pg = $('#page');
  pg.innerHTML = '<p class="mut">Loading…</p>';
  PAGES[A.page](pg, A.arg || {}).catch(e => pg.innerHTML = '<div class="alert">' + esc(e.message) + '</div>');
}
function go(p, arg) { A.page = p; A.arg = arg; try { history.replaceState(null, '', '#' + p); } catch (e) {} draw(); window.scrollTo(0, 0); }
function pageTop(title, sub, acts = '') { return '<div class="top"><div><h1>' + esc(title) + '</h1>' + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="acts">' + acts + '</div></div>'; }

function drawLogin(root) {
  root.innerHTML = '<div class="login"><img src="../logo.svg" alt="Bike Surgeon" style="width:260px;max-width:100%"><h1>Attendance admin</h1><p class="mut">Bike Surgeon · owner, HR and managers</p>' +
    '<form id="lf"><label>Mobile or email</label><input name="login" autocomplete="username" required><label>Password</label><input name="password" type="password" autocomplete="current-password" required>' +
    '<button class="btn y">Login</button></form></div>';
  $('#lf').onsubmit = e => { e.preventDefault(); act($('button', e.target), async () => { await api('login', formData(e.target)); await boot(); }); };
}
function myPassword() {
  modal('<h2>My password</h2><form id="pf" class="form"><div class="full"><label>Old password</label><input type="password" name="old" required></div><div class="full"><label>New password (8+ letters)</label><input type="password" name="new" minlength="8" required></div>' +
    '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Change</button></div></form>');
  $('#pf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const r = await api('my_password', formData(e.target)); closeModal(); toast(r.message); }); };
}

/* ---------- Today ---------- */
PAGES.today = async (pg, arg) => {
  const d = arg.date || A.me.today;
  const r = await api('today', { date: d });
  A.waiting = r.waiting;
  const c = r.counts;
  const isToday = d === A.me.today;
  pg.innerHTML = pageTop((isToday ? 'Today · ' : '') + dL(d), c.total + ' staff', '<input type="date" id="dd" value="' + d + '" max="' + A.me.today + '">' +
    '<a class="btn" href="' + exportUrl('attendance', { from: d, to: d }) + '">Export</a>' + (A.me.admin.full ? '<button class="btn y" id="send">Send report now</button>' : '')) +
    '<div class="tiles">' + [['present', 'Present', 'g'], ['late', 'Late', 'o'], ['absent', 'Absent', 'r'], ['not_yet', 'Not yet', ''], ['week_off', 'Week off', 'b'], ['leave', 'Leave', ''], ['check', 'Needs check', 'o']]
      .map(([k, l, cl]) => '<div class="tile click" data-f="' + k + '"><b class="' + cl + '">' + (c[k] || 0) + '</b><span>' + l + '</span></div>').join('') +
    '<div class="tile click" data-go="requests"><b class="o">' + r.waiting + '</b><span>Waiting approval</span></div></div>' +
    (r.alerts.length ? '<div class="alert">' + r.alerts.map(a => '<div data-go="' + a.go + '">' + esc(a.text) + ' →</div>').join('') + '</div>' : '') +
    '<div id="tb"></div>';
  const show = f => {
    const list = r.list.filter(x => !f || (f === 'present' ? x.entry : f === 'not_yet' ? x.kind === 'wait' : f === 'week_off' ? x.kind === 'off' : f === 'check' ? x.needs_check : x.kind === f));
    $('#tb').innerHTML = table(['Name', 'Department', 'Shift', 'Entry', 'Lunch', 'Exit', 'Place', 'Status'], list.map(x =>
      '<tr class="click" data-u="' + x.user_id + '"><td class="bold">' + esc(x.name) + '</td><td>' + esc(x.department) + '</td><td>' + esc(x.shift) + '</td><td>' + t12(x.entry) + '</td><td>' +
      (x.lunch_out ? t12(x.lunch_out) + '–' + (x.lunch_in ? t12(x.lunch_in) : '…') : '—') + '</td><td>' + t12(x.exit) + '</td><td' + (x.needs_check ? ' class="o bold"' : '') + '>' + esc(x.place || '—') + (x.needs_check ? ' ⚠' : '') + '</td>' +
      '<td><span class="chip ' + (KCHIP[x.kind] || '') + '">' + esc(x.status) + '</span></td></tr>'));
    $$('tr[data-u]').forEach(t => t.onclick = () => go('attendance', { user_id: t.dataset.u, from: d.slice(0, 8) + '01', to: d }));
  };
  show('');
  $$('[data-f]').forEach(t => t.onclick = () => { const on = t.classList.toggle('sel'); $$('[data-f]').forEach(x => x !== t && x.classList.remove('sel')); $$('[data-f]').forEach(x => x.style.borderColor = x.classList.contains('sel') ? '#111' : ''); show(on ? t.dataset.f : ''); });
  $$('[data-go]').forEach(t => t.onclick = () => go(t.dataset.go, t.dataset.go === 'attendance' ? { status: 'check' } : {}));
  $('#dd').onchange = e => go('today', { date: e.target.value });
  if ($('#send')) $('#send').onclick = e => act(e.target, async () => toast((await api('send_report', { kind: 'daily', date: d })).message));
};

/* ---------- Staff ---------- */
PAGES.staff = async (pg, arg) => {
  const r = await api('staff', { all: arg.all ? 1 : 0 });
  A.cache.staff = r;
  const money = r.money, full = A.me.admin.full;
  const q = (arg.q || '').toLowerCase();
  const rows = r.rows.filter(x => !q || (x.name + ' ' + x.mobile + ' ' + x.dept_label).toLowerCase().includes(q));
  pg.innerHTML = pageTop('Staff', r.rows.length + (arg.all ? ' staff (with inactive)' : ' active staff'), (full ? '<button class="btn y" id="add">+ New staff</button>' : '')) +
    '<div class="filters"><input id="q" placeholder="Search name, mobile, department" value="' + esc(arg.q || '') + '" style="min-width:260px"><label><input type="checkbox" id="all" ' + (arg.all ? 'checked' : '') + '> Show inactive</label></div>' +
    table(['Name', 'Department', 'Shift', 'Week off', 'Manager', 'Face', 'Phone'].concat(money ? [{ t: 'Salary', n: 1 }] : []).concat(['']), rows.map(x =>
      '<tr><td><div class="who">' + '<span class="pf">' + esc(x.name.trim().charAt(0).toUpperCase()) + (x.photo ? '<img loading="lazy" src="' + API + '?a=photo&user=' + x.id + '&v=' + x.photo + '" alt="" onerror="this.remove()">' : '') + '</span>' + '<div><b>' + esc(x.name) + '</b><div class="mut">' + esc(x.mobile) + (x.status !== 'active' ? ' · <span class="r">inactive</span>' : '') + '</div></div></div></td><td>' + esc(x.dept_label) + '</td>' +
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
function staffForm(x) {
  const r = A.cache.staff, me = A.me.admin, money = r.money, full = me.full;
  const opt = (list, val) => list.map(([v, l]) => '<option value="' + esc(v) + '"' + (String(v) === String(val ?? '') ? ' selected' : '') + '>' + esc(l) + '</option>').join('');
  const depts = Object.entries(A.me.depts);
  const tools = x ? '<div class="full" style="border-top:1px solid #eee;padding-top:12px"><label>Quick actions</label><div class="acts">' +
    '<button type="button" class="btn s" id="pw">Reset password</button><button type="button" class="btn s" id="fo">Open face registration</button><button type="button" class="btn s" id="dr">Reset phone</button>' +
    '<button type="button" class="btn s" id="wo">Change week off</button><button type="button" class="btn s" id="seeAtt">See attendance</button></div></div>' : '';
  if (!full) {
    modal('<h2>' + esc(x.name) + '</h2><p class="mut">' + esc(x.dept_label) + ' · ' + esc(x.shift || 'no shift') + ' · week off ' + esc(x.week_off || 'Sunday') + '</p><div class="form">' + tools + '</div><div class="mbtns"><button class="btn" onclick="closeModal()">Close</button></div>');
  } else {
    modal('<h2>' + (x ? 'Edit ' + esc(x.name) : 'New staff') + '</h2><form id="sf" class="form">' +
      '<div><label>Name</label><input name="name" value="' + esc(x?.name) + '" required></div><div><label>Mobile (login)</label><input name="mobile" value="' + esc(x?.mobile) + '" required inputmode="numeric"></div>' +
      (x ? '' : '<div class="full"><label>Password for the staff app (6+ letters)</label><input name="password" required minlength="6"><div class="hint">Face registration opens for 3 days automatically.</div></div>') +
      '<div><label>Department</label><select name="department">' + opt(depts, x?.department || 'mechanic') + '</select></div>' +
      '<div><label>Shift</label><select name="shift_id"><option value="">— pick —</option>' + opt(r.shifts.map(s => [s.id, s.name + ' (lunch ' + s.lunch_minutes + ' min)']), x?.shift_id) + '</select><div class="hint">New shift times: Week off & shifts page</div></div>' +
      '<div><label>Week off</label><select name="week_off_day"><option value="">' + (x?.week_off ? 'keep ' + x.week_off : 'Sunday (default)') + '</option>' + opt(DAYS.slice(1).map((d, i) => [i + 1, d]), '') + '</select></div>' +
      '<div><label>Week off change from</label><input type="date" name="week_off_from" value="' + (A.me.today > '2026-11-13' ? A.me.today : '2026-11-13') + '" min="2026-11-13"></div>' +
      '<div><label>Manager (approves requests)</label><select name="manager_admin_id"><option value="">By department</option>' + opt(r.admins.map(a => [a.id, a.name + ' · ' + (A.me.roles[a.role] || a.role)]), x?.manager_admin_id) + '</select></div>' +
      '<div><label>Email (optional)</label><input name="email" type="email" value="' + esc(x?.email) + '"></div>' +
      (money ? '<div><label>Monthly salary (Rs, 26 days)</label><input name="salary" inputmode="numeric" value="' + esc(x?.salary ?? '') + '"><div class="hint">Changes count from the 1st of this month</div></div>' +
        '<div><label>Free sick days a month</label><input name="sick_free" inputmode="numeric" value="' + esc(x?.sick_free ?? 2) + '"></div>' +
        '<div><label><input type="checkbox" name="pf_applicable" ' + (!x || x.pf_applicable ? 'checked' : '') + '> PF cut</label><input name="pf_amount" inputmode="numeric" value="' + esc(x?.pf_amount ?? 200) + '"></div>' : '') +
      (me.boss ? '<div><label>Incentive type</label><select name="incentive_scheme"><option value="">Automatic (by department)</option><option value="none"' + (x?.incentive_scheme === 'none' ? ' selected' : '') + '>No incentive</option>' +
        opt([['pharma_staff', 'Bike Pharma staff'], ['mechanic', 'Mechanic'], ['advisor', 'Service advisor'], ['pharma_manager', 'Bike Pharma manager']], x?.incentive_scheme) + '</select></div>' +
        '<div><label>Billing link (optional)</label><input name="billing_ref" placeholder="mechanic:12 or adviser:3" value="' + esc(x?.billing_ref) + '"><div class="hint">Empty = matched by name</div></div>' : '') +
      (x ? '<div><label>Status</label><select name="status">' + opt([['active', 'Active'], ['inactive', 'Inactive (left)']], x.status) + '</select></div>' : '') +
      tools + '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Save</button></div></form>', true);
    $('#sf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const d = formData(e.target); if (x) d.id = x.id; const res = await api('staff_save', d); closeModal(); toast(res.message); go('staff', A.arg); }); };
  }
  if (!x) return;
  $('#pw').onclick = () => { closeModal(); modal('<h2>New password for ' + esc(x.name) + '</h2><form id="pf" class="form"><div class="full"><input name="password" minlength="6" required placeholder="6+ letters"></div><div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Change</button></div></form>');
    $('#pf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const res = await api('staff_password', { id: x.id, password: e.target.password.value }); closeModal(); toast(res.message); }); }; };
  $('#fo').onclick = e => act(e.target, async () => { toast((await api('face_open', { id: x.id })).message); closeModal(); go('staff', A.arg); });
  $('#dr').onclick = e => act(e.target, async () => { toast((await api('device_reset', { id: x.id })).message); closeModal(); go('staff', A.arg); });
  $('#wo').onclick = () => { closeModal(); weekOffForm(x.id, x.name); };
  $('#seeAtt').onclick = () => { closeModal(); go('attendance', { user_id: x.id }); };
}
function weekOffForm(id, name) {
  const from = A.me.today > '2026-11-13' ? A.me.today : '2026-11-13';
  modal('<h2>Week off · ' + esc(name) + '</h2><form id="wf" class="form"><div><label>Day</label><select name="week_off_day">' + DAYS.slice(1).map((d, i) => '<option value="' + (i + 1) + '">' + d + '</option>').join('') + '</select></div>' +
    '<div><label>From date</label><input type="date" name="from" value="' + from + '" min="2026-11-13"></div><div class="full hint">Old days stay as they were. Default for everyone is Sunday.</div>' +
    '<div class="full mbtns"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button class="btn y">Save</button></div></form>');
  $('#wf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { const res = await api('week_off_set', { id, ...formData(e.target) }); closeModal(); toast(res.message); draw(); }); };
}

/* ---------- Week off & shifts ---------- */
PAGES.weekoff = async pg => {
  const r = await api('shifts');
  const full = A.me.admin.full;
  pg.innerHTML = pageTop('Week off & shifts', 'Shop is open all 7 days. Each staff has one week off (default Sunday).', full ? '<button class="btn y" id="ns">+ New shift</button>' : '') +
    (r.not_set.length ? '<div class="alert">Week off not set (counted as Sunday): ' + r.not_set.map(u => '<span data-w="' + u.id + '" data-n="' + esc(u.name) + '" style="text-decoration:underline;cursor:pointer">' + esc(u.name) + '</span>').join(', ') + '</div>' : '') +
    '<h3>Who is off on which day</h3><div class="cards">' + r.days.map(d => '<div class="card"><h3>' + d.day + ' <span class="chip">' + d.names.length + '</span></h3><div class="mut">' + (d.names.map(esc).join(', ') || '—') + '</div></div>').join('') + '</div>' +
    '<h3 style="margin-top:24px">Shifts</h3>' + table(['Name', 'Start', 'End', { t: 'Lunch', n: 1 }, { t: 'Staff', n: 1 }, ''], r.shifts.map(s =>
      '<tr><td class="bold">' + esc(s.name) + '</td><td>' + t12(s.start_time) + '</td><td>' + t12(s.end_time) + '</td><td class="n">' + s.lunch_minutes + ' min</td><td class="n">' + s.staff + '</td><td>' + (full ? '<button class="btn s" data-s="' + s.id + '">Edit</button>' : '') + '</td></tr>')) +
    '<p class="mut">Late rule is counted from each staff\'s own shift start: ' + 'grace, then late fines, then flat 50%, then half day. To move a staff to another shift, edit the staff.</p>';
  $$('[data-w]').forEach(s => s.onclick = () => weekOffForm(+s.dataset.w, s.dataset.n));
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
    (r.money ? '<div class="tile"><b class="r">' + rs(r.total.fine) + '</b><span>Fines</span></div><div class="tile"><b>' + rs(r.total.waived) + '</b><span>Waived</span></div>' : '') + '</div>' +
    table(['Staff', { t: 'Late', n: 1 }, { t: 'Half days', n: 1 }].concat(r.money ? [{ t: 'Fine', n: 1 }, { t: 'Waived', n: 1 }] : []).concat(['Days']), r.rows.map(x =>
      '<tr><td><b>' + esc(x.name) + '</b><div class="mut">' + esc(x.department) + (x.salary_set ? '' : ' · <span class="r">salary not set</span>') + '</div></td><td class="n">' + x.late + '</td><td class="n">' + x.half + '</td>' +
      (r.money ? '<td class="n r">' + rs(x.fine) + '</td><td class="n">' + rs(x.waived) + '</td>' : '') +
      '<td>' + x.days.map(d => '<span class="chip ' + (d.waived ? '' : d.status === 'half_day' ? 'o' : d.pct ? 'r' : 'y') + '" title="' + esc(d.reason || '') + '" style="margin:2px;cursor:' + (A.me.admin.full ? 'pointer' : 'default') + '" data-fw="' + d.id + '" data-wv="' + d.waived + '">' +
        dL(d.date).replace(/^\w+, /, '') + ' · ' + (d.status === 'half_day' ? 'half' : d.late + 'm ' + (d.pct ? d.pct + '%' : 'free')) + (d.waived ? ' ✓waived' : '') + '</span>').join('') + '</td></tr>'), { empty: 'No late days this month' });
  $('#fm').onchange = e => go('fines', { month: e.target.value });
  if (A.me.admin.full) $$('[data-fw]').forEach(c => c.onclick = () => fineWaive(+c.dataset.fw, c.dataset.wv === '1'));
};

/* ---------- Salary ---------- */
PAGES.salary = async (pg, arg) => {
  const m = arg.month || thisMonth();
  const r = await api('salary', { month: m });
  pg.innerHTML = pageTop('Salary · ' + mL(m), (r.running ? 'Month running: numbers so far. ' : '') + '26 days = full salary · per day = salary ÷ 26 · leave beyond free sick days and absents are cut',
    monthPicker('sm', m) + '<a class="btn" href="' + exportUrl('salary', { month: m }) + '">Export</a><a class="btn y" target="_blank" href="' + API + '?a=slip&month=' + m + '">Salary slips</a>') +
    '<div class="tiles"><div class="tile"><b>' + rs(r.total.net) + '</b><span>Net to pay</span></div><div class="tile"><b class="r">' + rs(r.total.fine) + '</b><span>Fines</span></div><div class="tile"><b>' + rs(r.total.pf) + '</b><span>PF</span></div><div class="tile"><b class="g">' + rs(r.total.week_off_pay) + '</b><span>Week off worked pay</span></div></div>' +
    table(['Staff', { t: 'Salary', n: 1 }, { t: 'Present', n: 1 }, { t: 'Absent', n: 1 }, { t: 'Half', n: 1 }, { t: 'Leave', n: 1 }, { t: 'Cut', n: 1 }, { t: 'Fines', n: 1 }, { t: 'PF', n: 1 }, { t: 'Week off +', n: 1 }, { t: 'Net', n: 1 }, ''], r.rows.map(x =>
      '<tr><td><b>' + esc(x.name) + '</b><div class="mut">' + esc(x.department) + '</div></td><td class="n">' + (x.salary_set ? rs(x.base) : '<span class="r">not set</span>') + '</td><td class="n">' + x.present + '</td><td class="n">' + x.absent + '</td><td class="n">' + x.half_days + '</td><td class="n">' + x.leaves + '</td>' +
      '<td class="n r">' + rs(x.absent_cut) + '</td><td class="n r">' + rs(x.fine) + '</td><td class="n">' + rs(x.pf) + '</td><td class="n g">' + rs(x.week_off_pay + x.extra_pay) + '</td><td class="n bold">' + rs(x.net) + '</td>' +
      '<td><a class="btn s" target="_blank" href="' + API + '?a=slip&month=' + m + '&user_id=' + x.user_id + '">Slip</a></td></tr>'));
  $('#sm').onchange = e => go('salary', { month: e.target.value });
};

/* ---------- Incentives ---------- */
PAGES.incentives = async (pg, arg) => {
  const m = arg.month || thisMonth();
  const r = await api('incentives', { month: m });
  const sh = r.sheet, approved = sh.status === 'approved';
  const groups = {};
  sh.rows.forEach(x => (groups[x.scheme] = groups[x.scheme] || []).push(x));
  pg.innerHTML = pageTop('Incentives · ' + mL(m), approved ? 'Approved by ' + esc(sh.approved_by) + ' · locked' : 'Draft. Auto numbers come from attendance and billing; type the rest. Only the owner approves.',
    monthPicker('im', m) + '<a class="btn" href="' + exportUrl('incentives', { month: m }) + '">Export</a>' +
    (r.can_approve ? (approved ? '<button class="btn" id="reo">Reopen</button>' : '<button class="btn y" id="apr">Approve ' + rs(sh.total) + '</button>') : '')) +
    (!r.billing_ok ? '<div class="alert">Billing is not linked (' + (r.billing_set ? 'cannot connect' : 'not set in config') + '): vehicles, 5-star and repeat customers must be typed by hand.</div>' : '') +
    '<div class="tiles"><div class="tile"><b>' + rs(sh.total) + '</b><span>Total this month</span></div><div class="tile"><b>' + sh.rows.length + '</b><span>Staff with incentive</span></div></div>' +
    Object.entries(groups).map(([sc, rows]) => {
      const kdefs = r.schemes[sc].kpis;
      return '<h3>' + esc(r.schemes[sc].label) + '</h3>' + table(['Staff'].concat(kdefs.map(k => ({ t: k.label + ' (max ' + k.max + ')' }))).concat([{ t: 'Total', n: 1 }]), rows.map(x =>
        '<tr><td><b>' + esc(x.name) + '</b>' + (x.billing_name ? '<div class="mut">billing: ' + esc(x.billing_name) + '</div>' : '') + (sc === 'pharma_staff' ? '<div class="kpi"><small>Sales target</small>' + (x.can_edit ? '<input data-k="sales_target" data-u="' + x.user_id + '" value="' + (x.sales_target ?? '') + '" placeholder="200000">' : rs(x.sales_target ?? 200000)) + '</div>' : '') + '</td>' +
        kdefs.map(k => { const v = x.kpis[k.key]; const auto = k.src === 'attendance' || k.src === 'punctuality';
          const inp = k.input === 'yesno' ? '<select data-k="' + k.key + '" data-u="' + x.user_id + '"><option value="">—</option><option value="1"' + (v.manual === 1 ? ' selected' : '') + '>Yes</option><option value="0"' + (v.manual === 0 ? ' selected' : '') + '>No</option></select>'
            : '<input data-k="' + k.key + '" data-u="' + x.user_id + '" value="' + (v.manual ?? '') + '" placeholder="' + (v.auto ?? '') + '" title="' + esc(k.help || '') + '">';
          return '<td class="kpi">' + (auto || !x.can_edit ? '<b>' + (v.value ?? '—') + '</b>' : inp) + '<small>' + esc(v.text || (k.src === 'billing' && v.auto === null ? 'type it' : '')) + '</small><small class="' + (v.amount > 0 ? 'g' : '') + '">= ' + rs(v.amount) + '</small></td>'; }).join('') +
        '<td class="n bold">' + rs(x.total) + '</td></tr>'));
    }).join('') + (sh.rows.length ? '' : '<p class="mut">No staff with incentives.</p>');
  $('#im').onchange = e => go('incentives', { month: e.target.value });
  $$('[data-k]').forEach(i => i.onchange = () => act(null, async () => { await api('incentive_save', { month: m, user_id: +i.dataset.u, kpi: i.dataset.k, value: i.value }); toast('Saved'); go('incentives', { month: m }); }));
  if ($('#apr')) $('#apr').onclick = e => { modal('<h2>Approve incentives?</h2><p>' + mL(m) + ': total <b>' + rs(sh.total) + '</b>. After this the numbers are locked (you can reopen).</p><div class="mbtns"><button class="btn" onclick="closeModal()">Cancel</button><button class="btn y" id="yes">Approve</button></div>');
    $('#yes').onclick = ev => act(ev.target, async () => { toast((await api('incentive_approve', { month: m })).message); closeModal(); draw(); }); };
  if ($('#reo')) $('#reo').onclick = e => act(e.target, async () => { toast((await api('incentive_approve', { month: m, reopen: 1 })).message); draw(); });
};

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
PAGES.security = async (pg, arg) => {
  const m = arg.month || thisMonth();
  const r = await api('security', { month: m });
  const c = r.counts;
  pg.innerHTML = pageTop('GPS & security', 'Blocked tries and entries that need a look: far from shop, weak GPS, face not matching, no blink', monthPicker('sm', m)) +
    '<div class="tiles"><div class="tile"><b class="r">' + (c.blocked || 0) + '</b><span>Blocked</span></div><div class="tile"><b class="o">' + (c.check || 0) + '</b><span>Allowed, check</span></div><div class="tile"><b>' + (c.face || 0) + '</b><span>Face not matching</span></div><div class="tile"><b>' + (c.blink || 0) + '</b><span>No blink</span></div><div class="tile"><b>' + (c.far || 0) + '</b><span>Away from shop</span></div></div>' +
    table(['When', 'Staff', 'What', 'Result', 'Distance', 'Photo', ''], r.rows.map(x =>
      '<tr><td>' + esc(x.at.slice(5, 16)) + '</td><td class="bold">' + esc(x.name) + '</td><td>' + esc(x.what) + ' <span class="mut">(' + esc(x.action) + ')</span></td>' +
      '<td><span class="chip ' + (x.result === 'blocked' ? 'r' : 'o') + '">' + esc(x.result) + '</span></td><td>' + (x.distance !== null ? Math.round(x.distance) + ' m' : '—') + (x.map ? ' <a target="_blank" rel="noopener" href="' + x.map + '">map</a>' : '') + '</td>' +
      '<td>' + (x.has_photo ? '<a target="_blank" href="' + API + '?a=photo&sec=' + x.id + '">photo</a>' : '—') + '</td><td>' + (+x.reviewed ? '<span class="mut">seen</span>' : '<button class="btn s" data-rv="' + x.id + '">Seen</button>') + '</td></tr>'), { empty: 'Nothing this month' });
  $('#sm').onchange = e => go('security', { month: e.target.value });
  $$('[data-rv]').forEach(b => b.onclick = () => act(b, async () => { await api('security_review', { id: +b.dataset.rv }); b.outerHTML = '<span class="mut">seen</span>'; }));
};

/* ---------- Org chart ---------- */
PAGES.org = async pg => {
  const r = await api('org');
  pg.innerHTML = pageTop('Org chart', 'Who approves whom. Staff go to the manager of their department (or the one set on the staff).') +
    '<div class="cards">' + r.admins.filter(a => a.owner).map(a => '<div class="card" style="border-color:#111"><h3>' + esc(a.name) + '</h3><span class="chip y">' + esc(a.role) + '</span></div>').join('') + '</div><div style="height:12px"></div>' +
    '<div class="cards">' + r.admins.filter(a => !a.owner).map(a => '<div class="card"><h3>' + esc(a.name) + '</h3><span class="chip">' + esc(a.role) + '</span><p class="mut">' + (a.team.length ? a.team.length + ' staff: ' + a.team.map(t => esc(t.name)).join(', ') : 'No staff') + '</p></div>').join('') +
    (r.no_manager.length ? '<div class="card"><h3>Owner decides</h3><p class="mut">' + r.no_manager.map(t => esc(t.name) + ' (' + esc(t.department) + ')').join(', ') + '</p></div>' : '') + '</div>';
};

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
    '<div class="full"><h3>Face + phone</h3></div>' + F('face_threshold', 'Face strictness (0.30–0.60)', 'Lower = stricter. 0.50 is good.') +
    '<div><label>Blink check</label><select name="blink_check"><option value="1"' + (s.blink_check === '1' ? ' selected' : '') + '>On</option><option value="0"' + (s.blink_check === '0' ? ' selected' : '') + '>Off</option></select></div>' +
    '<div><label>One phone per staff</label><select name="one_phone"><option value="1"' + (s.one_phone === '1' ? ' selected' : '') + '>On</option><option value="0"' + (s.one_phone === '0' ? ' selected' : '') + '>Off</option></select></div>' +
    F('offline_hours', 'Offline entry allowed (hours)', 'No internet: phone saves and sends later') +
    '<div class="full"><h3>Late rules (from each shift start)</h3></div>' + F('grace_minutes', 'Grace minutes') + F('late_free', 'Free lates a month') +
    F('late_pcts', 'Late fine % (3rd, 4th, ...)', 'After the list = 100% of a day') + '<div class="hint full">After start + 75 min: flat 50%. After start + 3 h 15 min: half day. (Old app: 11:15 and 1:15 for a 10 AM shift.)</div>' +
    '<div class="full"><h3>Reports</h3></div>' + F('report_email', 'Report email(s)', 'Comma separated') + F('absent_alert_time', 'Absent alert at', '', 'time') + F('daily_report_time', 'Daily report at', '', 'time') +
    '<div class="full mbtns"><button class="btn y">Save settings</button></div></form>';
  $('#addip').onclick = () => { const i = $('[name=shop_ips]'); const l = i.value.split(',').map(x => x.trim()).filter(Boolean); if (!l.includes(r.your_ip)) l.push(r.your_ip); i.value = l.join(', '); };
  $('#stf').onsubmit = e => { e.preventDefault(); act($('.btn.y', e.target), async () => { toast((await api('settings_save', { settings: formData(e.target) })).message); }); };
};

async function boot() {
  try { A.me = await api('me'); } catch (e) { A.me = null; }
  const h = location.hash.slice(1);
  if (h && PAGES[h]) A.page = h;
  if (A.me) api('today', {}).then(r => { A.waiting = r.waiting; const b = $('[data-p=requests]'); if (b && r.waiting) b.innerHTML = 'Requests <span class="chip y">' + r.waiting + '</span>'; }).catch(() => {});
  draw();
}
boot();
