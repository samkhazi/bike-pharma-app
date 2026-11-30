/* Staff link: login, today, history, leave requests, profile. Attendance is marked on the shop screen. */
'use strict';
const API_BASE = '../api/';
/* ---------- api ---------- */
async function api(a, data = {}) {
  let res;
  try {
    res = await fetch(API_BASE + 'staff.php?a=' + a, { method: 'POST', credentials: 'same-origin', headers: { 'X-App': 'bs-att', 'Content-Type': 'application/json' }, body: JSON.stringify({ device_id: deviceId(), ...data }) });
  } catch (e) { const er = new Error('No internet'); er.offline = true; throw er; }
  let j = {};
  try { j = await res.json(); } catch (e) { j = { ok: false, message: 'Server error (' + res.status + ')' }; }
  if (j.login) { S.me = null; render(); }
  if (!j.ok) { const er = new Error(j.message || 'Error'); er.data = j; throw er; }
  return j;
}
/* ---------- screens ---------- */
function render() {
  const app = $('#app');
  if (!S.me) return renderLogin(app);
  const tabs = { home: renderHome, history: renderHistory, requests: renderRequests, profile: renderProfile };
  (tabs[S.tab] || renderHome)(app);
  app.insertAdjacentHTML('beforeend', '<nav class="tabs"><div>' + [['home', 'Home'], ['history', 'History'], ['requests', 'Requests'], ['profile', 'Profile']]
    .map(([k, l]) => '<button data-tab="' + k + '" class="' + (S.tab === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div></nav>');
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; render(); window.scrollTo(0, 0); });
}

function renderLogin(app) {
  app.innerHTML = '<div class="center mt"><img class="wm big" src="../logo.svg" alt="Bike Surgeon" style="margin:24px auto 12px"><h2 class="t">Attendance</h2><p class="muted">Login with your mobile number</p></div>' +
    '<form id="lf"><label>Mobile number</label><input name="mobile" type="tel" inputmode="numeric" autocomplete="username" maxlength="14" required>' +
    '<label>Password</label><input name="password" type="password" autocomplete="current-password" required>' +
    '<button class="btn mt" type="submit">Login</button></form><p class="muted center" style="font-size:13px">Forgot password? Ask your manager.<br>Attendance is marked on the shop screen.</p>';
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target), b = $('button', e.target); b.disabled = true;
    try { await api('login', { mobile: f.get('mobile'), password: f.get('password'), device_name: deviceName() }); await loadMe(); }
    catch (er) { toast(er.message, true); } finally { b.disabled = false; }
  };
}

function renderHome(app) {
  const me = S.me, t = me.today, sh = t.shift, r = t.row, m = me.month;
  let status = 'Not marked yet', stc = '';
  if (r && r.status === 'leave') { status = 'On leave today'; stc = 'blue'; }
  else if (r && r.entry) { status = 'In at ' + t12(r.entry) + (r.exit ? ' · Out ' + t12(r.exit) : ''); stc = r.status === 'half_day' || r.is_late ? 'orange' : 'green'; }
  else if (t.is_week_off) status = 'Week off today';
  app.innerHTML = '<div class="head">' + meAv('') + '<div><h1>Hi, ' + esc(me.user.name.split(' ')[0]) + '</h1><small>' + esc(me.user.department) + ' · ' + dLabel(t.date) + '</small></div></div>' +
    '<div class="card dark"><div class="lab">Today\'s shift</div>' +
    (sh.set ? '<div class="big">' + t12(sh.start) + ' – ' + t12(sh.end) + '</div><div class="sub">Week off: ' + esc(t.week_off_day) + ' · On time till ' + t12(addMin(sh.start, t.grace)) + '</div>'
      : '<div class="big">Shift not set</div><div class="sub">Ask your manager to set your shift</div>') + '</div>' +
    '<div class="card"><b class="' + stc + '">' + esc(status) + '</b>' + (r && r.lunch_out ? '<div class="muted">Lunch ' + t12(r.lunch_out) + ' – ' + t12(r.lunch_in) + '</div>' : '') + '</div>' +
    (r && r.is_late && r.status !== 'half_day' ? '<div class="banner">Late ' + r.minutes_late + ' min today</div>' : '') +
    (r && r.status === 'half_day' && r.entry ? '<div class="banner">Half day (came after the late limit)</div>' : '') +
    (t.early_exit_ok ? '<div class="banner b">Early exit approved from ' + t12(t.early_exit_ok) + '</div>' : '') +
    '<div class="banner b">Mark entry, lunch and exit on the shop screen.</div>' +
    '<div class="lab">' + mLabel(t.date.slice(0, 7)).split(' ')[0] + ' so far</div>' +
    '<div class="three"><div class="stat"><b class="green">' + m.present + '</b><span>Present</span></div><div class="stat"><b class="orange">' + m.late + '</b><span>Late</span></div><div class="stat"><b class="red">' + m.absent + '</b><span>Absent</span></div></div>' +
    '<button class="btn" id="askLeave">Ask for leave</button>' +
    (t.pending.length ? '<div class="card"><div class="lab">Waiting for approval</div>' + t.pending.map(p => '<div>' + esc(reqName(p.type)) + ' · ' + dLabel(p.date_from) + '</div>').join('') + '</div>' : '');
  $('#askLeave').onclick = () => { S.tab = 'requests'; S.reqType = 'leave'; render(); };
}

async function renderHistory(app) {
  const m = S.histMonth || S.me.today.date.slice(0, 7);
  S.histMonth = m;
  app.innerHTML = '<h2 class="t">My attendance</h2><div class="month"><button id="pm">‹</button><b>' + mLabel(m) + '</b><button id="nm" ' + (m >= S.me.today.date.slice(0, 7) ? 'disabled' : '') + '>›</button></div><div id="hl" class="muted">Loading…</div>';
  const move = n => { const d = new Date(m + '-15T12:00:00'); d.setMonth(d.getMonth() + n); S.histMonth = d.getFullYear() + '-' + pad(d.getMonth() + 1); render(); };
  $('#pm').onclick = () => move(-1); $('#nm').onclick = () => move(1);
  try {
    const h = m === S.me.today.date.slice(0, 7) ? S.me.month : await api('history', { month: m });
    if (S.histMonth !== m) return;
    $('#hl').outerHTML = '<div class="three"><div class="stat"><b class="green">' + h.present + '</b><span>Present</span></div><div class="stat"><b class="orange">' + h.late + '</b><span>Late</span></div><div class="stat"><b class="red">' + h.absent + '</b><span>Absent</span></div></div>' +
      '<div class="three"><div class="stat"><b class="blue">' + h.leave + '</b><span>Leave</span></div><div class="stat"><b>' + h.week_off + '</b><span>Week off</span></div><div class="stat"><b>' + h.days.length + '</b><span>Days</span></div></div>' +
      '<div class="card list">' + (h.days.length ? h.days.map(d => '<div class="it row"><div><b>' + dLabel(d.date) + '</b><div class="muted" style="font-size:13px">' + (d.entry ? t12(d.entry) + ' – ' + t12(d.exit) : '—') + '</div></div><span class="chip ' +
        (d.late ? 'o' : STATUS_CHIP[d.status] || '') + '">' + esc(d.late ? 'Late ' + d.late + ' min' : d.label) + '</span></div>').join('') : '<p class="muted">No days yet</p>') + '</div>';
  } catch (e) { $('#hl').textContent = e.message; }
}

const reqName = t => ({ leave: 'Leave', early_exit: 'Early exit', missed_punch: 'Missed punch', new_phone: 'New phone' }[t] || t);
async function renderRequests(app) {
  const type = S.reqType || 'leave', today = S.me.today.date;
  app.innerHTML = '<h2 class="t">Requests</h2><div class="card"><div class="lab">New request · goes to ' + esc(S.me.user.manager) + '</div>' +
    '<div class="seg">' + [['leave', 'Leave'], ['early_exit', 'Early exit'], ['missed_punch', 'Missed punch']].map(([k, l]) => '<button type="button" data-t="' + k + '" class="' + (type === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
    '<form id="rf">' +
    (type === 'leave' ? '<div class="two"><div><label>From</label><input type="date" name="date_from" value="' + today + '" required></div><div><label>To</label><input type="date" name="date_to" value="' + today + '" required></div></div>' : '') +
    (type === 'early_exit' ? '<div class="two"><div><label>Day</label><input type="date" name="date_from" value="' + today + '" required></div><div><label>Leave at</label><input type="time" name="time" required></div></div>' : '') +
    (type === 'missed_punch' ? '<div class="two"><div><label>Day</label><input type="date" name="date_from" max="' + today + '" required></div><div><label>Time</label><input type="time" name="time" required></div></div><label>Which one</label><select name="punch"><option value="entry">Entry</option><option value="exit">Exit</option></select>' : '') +
    '<label>Reason</label><textarea name="reason" rows="2" maxlength="500" required></textarea><button class="btn mt" type="submit">Send</button></form></div>' +
    '<div class="lab">My requests</div><div class="card list" id="rl"><span class="muted">Loading…</span></div>';
  app.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { S.reqType = b.dataset.t; render(); });
  $('#rf').onsubmit = async e => {
    e.preventDefault(); const b = $('button[type=submit]', e.target); b.disabled = true;
    try { const r = await api('request', { type, ...Object.fromEntries(new FormData(e.target)) }); toast(r.message); S.reqType = null; render(); loadMe(); }
    catch (er) { toast(er.message, true); } finally { b.disabled = false; }
  };
  try {
    const r = await api('requests');
    const chip = { pending: 'y', approved: 'g', rejected: 'r', cancelled: '' };
    $('#rl').innerHTML = r.rows.length ? r.rows.map(x => '<div class="it"><div class="row"><b>' + esc(reqName(x.type)) + '</b><span class="chip ' + chip[x.status] + '">' + esc(x.status) + '</span></div>' +
      '<div class="muted" style="font-size:13px">' + (x.date_from ? dLabel(x.date_from) + (x.date_to && x.date_to !== x.date_from ? ' – ' + dLabel(x.date_to) : '') : '') + (x.time_value ? ' · ' + t12(x.time_value) : '') + (x.punch ? ' · ' + x.punch : '') + '</div>' +
      '<div style="font-size:14px">' + esc(x.reason) + '</div>' + (x.decision_note ? '<div class="muted" style="font-size:13px">Note: ' + esc(x.decision_note) + '</div>' : '') +
      (x.status === 'pending' ? '<button class="btn out small mt" data-c="' + x.id + '">Cancel</button>' : '') + '</div>').join('') : '<span class="muted">No requests yet</span>';
    app.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { try { await api('cancel_request', { id: +b.dataset.c }); render(); loadMe(); } catch (e) { toast(e.message, true); } });
  } catch (e) { $('#rl').textContent = e.message; }
}

function renderProfile(app) {
  const u = S.me.user, sh = S.me.today.shift;
  app.innerHTML = '<h2 class="t">Profile</h2><div class="card"><div class="row">' + meAv(' big') + '<div style="flex:1"><b>' + esc(u.name) + '</b><div class="muted">' + esc(u.mobile) + '</div></div></div></div>' +
    '<div class="card list"><div class="it row"><span class="muted">Department</span><b>' + esc(u.department) + '</b></div><div class="it row"><span class="muted">Manager</span><b>' + esc(u.manager) + '</b></div>' +
    '<div class="it row"><span class="muted">Shift</span><b>' + (sh.set ? t12(sh.start) + ' – ' + t12(sh.end) : 'Not set') + '</b></div><div class="it row"><span class="muted">Lunch</span><b>' + (sh.lunch || 0) + ' min</b></div>' +
    '<div class="it row"><span class="muted">Week off</span><b>' + esc(S.me.today.week_off_day) + '</b></div><div class="it row"><span class="muted">Face</span><b class="' + (S.me.face_registered ? 'green">Registered ✓' : 'red">Not registered') + '</b></div></div>' +
    '<button class="btn out" id="lo">Logout</button><p class="muted center" style="font-size:12px">Wrong shift or week off? Tell your manager.</p>';
  $('#lo').onclick = logout;
}

async function logout() { try { await api('logout'); } catch (e) {} S.me = null; render(); }

async function loadMe() {
  try { S.me = await api('me'); }
  catch (e) { if (e.offline && S.me) { toast('No internet', true); return; } if (!e.data || !e.data.login) toast(e.message, true); S.me = null; }
  if (S.me) store.set('bs_me', S.me);
  render();
}


(async function start() {
  await loadMe();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) loadMe(); });
})();

function meAv(c) {
  const u = S.me.user;
  return '<div class="av' + c + '">' + (u.photo ? '<img src="' + API_BASE + 'staff.php?a=photo&v=' + u.photo + '" alt="" onerror="this.remove()">' : '') + esc(u.name.trim().charAt(0).toUpperCase()) + '</div>';
}
