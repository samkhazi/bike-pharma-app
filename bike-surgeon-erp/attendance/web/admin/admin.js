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
  const tools = x ? '<div class="full" style="border-top:1px solid #eee;padding-top:12px"><label>Quick actions</label><div class="acts">' +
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
function incPart(x, k) {
  const full = k.max > 0 && k.amount >= k.max;
  return '<div class="ip ' + esc(k.status) + '"><div class="ipl"><span>' + esc(k.label) + '</span><b class="' + (full ? 'g' : incBad(k.status) ? 'r' : '') + '">' + inr(k.amount) + ' <i>of ' + inr(k.max) + '</i></b></div>' +
    incBar(k) + '<small>' + esc(k.text) + '</small>' + (k.warn ? '<small class="o">' + esc(k.warn) + '</small>' : '') +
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
    '<span>' + t.job_cards + ' job cards completed</span>' + (t.feedback_real ? '<span>5-star ' + pc(t.five, t.rated) + '% of ' + t.rated + ' answered calls</span>' : '<span class="mut">Feedback calls not counted: not real calls now</span>') +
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
    teams.map(t => '<a class="btn" href="' + pdfUrl('team:' + (t.key || 'none')) + '"><b>' + esc(t.key ? t.label + ' team' : 'No team') + '</b>' + (t.lead ? '<span>' + esc(t.lead) + ' + team</span>' : '') + '</a>').join('') +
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
const incCtr = x => x.counter ? ' · Counter ' + x.counter.no + ' (' + esc(x.counter.brands) + ')' : '';
function incCard(x, sh) {
  const st = x.state || {};
  return '<div class="icard' + (st.cls === 'o' || st.cls === 'r' ? ' warn' : '') + '">' +
    '<div class="ih"><span class="av">' + esc(initials(x.name)) + '</span><div class="nm"><b>' + esc(x.name) + '</b><small>' + esc(x.scheme_label) + incCtr(x) + (x.link ? ' · billing: ' + esc(x.link.name) : '') + '</small></div>' +
    '<span class="chip ' + esc(st.cls) + '">' + esc(st.text) + '</span></div>' +
    '<div class="itot"><b>' + inr(x.total) + '</b><span>of ' + inr(x.max) + (x.group === 'motolab' ? ' at ' + mlL(sh.ml_start || 600000) : '') + '</span>' +
    (x.pace_total !== null && x.pace_total !== undefined ? '<small>' + inr(x.pace_total) + ' at this pace</small>' : '') + '</div>' + incGate(x) + (x.note ? '<div class="inote">' + esc(x.note) + '</div>' : '') +
    x.kpis.map(k => incPart(x, k)).join('') +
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
    '<a class="btn" href="' + exportUrl('incentives', { month: m }) + '">Excel</a><button class="btn" id="ipdf">PDF</button>' + (r.can_teams ? '<button class="btn" id="iteams">Teams</button>' : '') +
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
    const tiles = '<div class="tiles"><div class="tile"><b>' + inr(sh.total) + '</b><span>' + (running ? 'Earned so far' : 'Earned') + ' · ' + sh.rows.length + ' staff' + (sh.pace_total !== null && sh.pace_total !== undefined ? '<br>' + inr(sh.pace_total) + ' at this pace' : '') + '</span></div>' +
      '<div class="tile"><b>' + inr(sh.max) + '</b><span>Max this month' + (counts.motolab ? ' (Moto Lab grows with sales)' : '') + '</span></div>' +
      '<div class="tile"><b class="g">' + (tl[running ? 'on' : 'full'] || 0) + '</b><span>' + (running ? 'on track' : 'full') + TL.filter(([k]) => tl[k]).map(([k, l, c]) => ' · <b class="' + c + '">' + tl[k] + ' ' + l + '</b>').join('') + '</span></div>' +
      '<div class="tile"><b' + (tt.manager + tt.owner ? ' class="o"' : '') + '>' + (tt.manager + tt.owner) + '</b><span>to type · manager ' + tt.manager + ' · owner ' + tt.owner + '</span></div></div>';
    const chips = '<div class="ichips">' + INC_CHIPS.filter(([k]) => k === 'all' || counts[k]).map(([k, l]) => '<button data-ch="' + k + '"' + ((A.incChip || 'all') === k ? ' class="on"' : '') + '>' + l + '<i>' + (counts[k] || 0) + '</i></button>').join('') +
      '<input id="iq" placeholder="Search a name" value="' + esc(A.incQ || '') + '"></div>';
    pg.innerHTML = pageTop('Incentives · ' + mL(m), sub, acts) + alerts + tiles + chips + '<div id="ibody"></div>' +
      '<p class="ifoot">Bar = how much of the part is reached so far. Green amount = earned in full. "At this pace" = what the month gives if the rest of the month goes like the days so far. ' +
      'Typed parts: the owner types them; everything else updates by itself from attendance, job cards, feedback calls and bills. ' +
      (sh.gate_pct > 0 ? 'Attendance is a must: present on fewer than ' + sh.gate_pct + '% of the working days = no incentive that month (Settings). ' : '') +
      'Teams: the owner picks who is under whom. After the month ends the owner approves it and the month locks.</p>';
  }
  const body = () => {
    const ib = $('#ibody');
    {
      const rows = incRows(sh);
      if (!rows.length) { ib.innerHTML = '<p class="mut">' + (sh.rows.length ? 'Nobody matches.' : 'No staff with incentives.') + '</p>'; return; }
      if (view === 'table') {
        ib.innerHTML = table(['Staff', 'Role', { t: 'Earned', n: 1 }, { t: 'Max', n: 1 }, { t: 'At this pace', n: 1 }, 'Status', 'Parts'], rows.map(x =>
          '<tr' + (x.user_id > 0 ? ' class="click" data-det="' + x.user_id + '"' : '') + '><td><b>' + esc(x.name) + '</b>' + (x.link ? '<div class="mut">billing: ' + esc(x.link.name) + '</div>' : '') + (x.note ? '<div class="mut">' + esc(x.note) + '</div>' : '') + '</td><td>' + esc(x.scheme_label) + incCtr(x) + '</td>' +
          '<td class="n bold">' + inr(x.total) + '</td><td class="n">' + inr(x.max) + '</td><td class="n">' + (x.pace_total === null || x.pace_total === undefined ? '—' : inr(x.pace_total)) + '</td>' +
          '<td><span class="chip ' + esc(x.state.cls) + '">' + esc(x.state.text) + '</span></td><td class="parts">' +
          x.kpis.map(k => '<span class="' + (k.max > 0 && k.amount >= k.max ? 'g' : incBad(k.status) ? 'r' : '') + '">' + esc(k.label) + ' ' + inr(k.amount) + '</span>').join(' · ') + '</td></tr>'));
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
  const parts = '<div class="tw"><table><thead><tr><th>Part</th><th>This month</th><th class="n">Earned</th><th class="n">Max</th></tr></thead><tbody>' + x.kpis.map(k =>
    '<tr><td><b>' + esc(k.label) + '</b>' + (k.need ? '<div><small>Needs: ' + esc(k.need) + '</small></div>' : '') + '<div class="mut">' + esc(k.help) + '</div></td><td>' + esc(k.text) + (k.warn ? '<div class="o">' + esc(k.warn) + '</div>' : '') + (k.hint ? '<div class="mut">' + esc(k.hint) + '</div>' : '') +
    (k.cut ? '<div class="r">Cut by attendance · would be ' + inr(k.cut) + '</div>' : '') +
    (k.typed && k.typed.by ? '<div class="mut">Typed by ' + esc(k.typed.by) + (k.typed.note ? ': ' + esc(k.typed.note) : '') + '</div>' : '') + '</td>' +
    '<td class="n ' + (k.max > 0 && k.amount >= k.max ? 'g' : incBad(k.status) ? 'r' : '') + '"><b>' + inr(k.amount) + '</b>' + (k.pace_amount !== null && k.pace_amount !== undefined && k.pace_amount !== k.amount ? '<div class="mut">' + inr(k.pace_amount) + ' at pace</div>' : '') + '</td><td class="n">' + inr(k.max) + '</td></tr>').join('') + '</tbody></table></div>';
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
    incGate(x) + parts + att + svc + stock + cmp + back + rep + jobs + cb + link +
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
  pg.innerHTML = pageTop('Org chart', phone ? 'Tap a manager to open the team. Tap a name to mark today.' : 'Who reports to whom. Add staff under a manager and the chart grows by itself.',
    '<span class="oc-n"><b>' + r.total + '</b> staff</span>' +
    '<label class="oc-q"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><input id="ocq" placeholder="Find a person" autocomplete="off"></label>' +
    '<span class="oc-zg"><button id="oczm" title="Smaller">−</button><b id="ocz">100%</b><button id="oczp" title="Bigger">+</button><button id="ocfit">Fit</button></span>' +
    '<button class="btn" id="ocpng">↓ PNG</button><button class="btn y" id="ocpr">Print</button>') +
    '<div class="oc-lg">' + (phone ? '' : team + '<i></i><span class="mut">Today</span>') + today + (phone ? '' : '<span class="oc-tip">Click a name: mark today, see attendance, edit</span>') + '</div>' +
    '<div class="oc-v" id="ocv"></div>';
  $('#ocpng').onclick = e => act(e.target, ocPng);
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
  const done = () => { document.body.classList.remove('oc-print'); A.ocPrinting = false; ocZoom(old); removeEventListener('afterprint', done); };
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
    '<div class="full"><h3>Face + phone</h3></div>' + F('face_threshold', 'Face strictness (0.30–0.65)', 'Lower = stricter. 0.60 is good (as in the old app). A face a little over it is still marked, with a Face check flag and its photo.') +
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
  try { A.me = await api('me'); } catch (e) { A.me = null; }
  const h = location.hash.slice(1);
  if (h && PAGES[h]) A.page = h;
  if (A.me) api('today', {}).then(r => { A.waiting = r.waiting; const b = $('[data-p=requests]'); if (b && r.waiting) b.innerHTML = 'Requests <span class="chip y">' + r.waiting + '</span>'; }).catch(() => {});
  draw();
}
boot();
