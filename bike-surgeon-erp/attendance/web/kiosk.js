/* Shop screen: all staff, tap a name, face + blink, mark. Like the old app, but the face must match the tapped staff on the server. */
'use strict';
document.body.classList.add('kiosk');
const K = { token: store.get('bs_kiosk', ''), list: null, q: '' };

async function kapi(a, data = {}) {
  let res;
  try { res = await fetch('api/kiosk.php?a=' + a, { method: 'POST', credentials: 'same-origin', headers: { 'X-App': 'bs-att', 'X-Kiosk': K.token, 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); }
  catch (e) { const er = new Error('No internet'); er.offline = true; throw er; }
  let j; try { j = await res.json(); } catch (e) { j = { ok: false, message: 'Server error (' + res.status + ')' }; }
  if (j.kiosk === false) { K.token = ''; store.set('bs_kiosk', ''); draw(); }
  if (!j.ok) { const er = new Error(j.message || 'Error'); er.data = j; throw er; }
  return j;
}

const kq = { all: () => store.get('bs_kqueue', []), save: q => store.set('bs_kqueue', q) };
async function syncK() {
  const q = kq.all(); if (!q.length || !navigator.onLine || !K.token) return;
  const left = [];
  for (const it of q) {
    try { const r = await kapi('mark', it); toast('Saved from offline: ' + it.name + ' · ' + r.message); }
    catch (e) { if (e.offline) left.push(it); else toast('Offline mark for ' + it.name + ' not saved: ' + e.message, true); }
  }
  kq.save(left); load();
}
window.addEventListener('online', syncK);

function draw() {
  const app = $('#app');
  if (!K.token) {
    app.innerHTML = '<div class="center mt"><img class="wm big" src="logo.svg" alt="Bike Surgeon" style="margin:24px auto 12px"><h2 class="t">Shop attendance screen</h2>' +
      '<p class="muted">Turn on this phone / tablet once with an owner, HR or manager login. After that all staff mark here with their face.</p></div>' +
      '<form id="af" style="max-width:420px;margin:0 auto"><label>Admin mobile or email</label><input name="login" required autocomplete="username"><label>Password</label><input name="password" type="password" required autocomplete="current-password">' +
      '<label>Screen name</label><input name="name" placeholder="Shop counter tablet"><button class="btn mt">Turn on this screen</button></form>' +
      '<p class="center"><a href="me/">Staff: see your days and ask for leave →</a></p>';
    $('#af').onsubmit = async e => {
      e.preventDefault(); const b = $('button', e.target); b.disabled = true;
      try { const r = await kapi('activate', Object.fromEntries(new FormData(e.target))); K.token = r.token; store.set('bs_kiosk', r.token); toast('Screen is on: ' + r.name); load(); startGps(); loadModels().catch(() => {}); }
      catch (er) { toast(er.message, true); } finally { b.disabled = false; }
    };
    return;
  }
  if (!K.list) { app.innerHTML = '<div class="splash"><img class="wm big" src="logo.svg" alt="Bike Surgeon"><p>Loading staff…</p></div>'; return; }
  const L = K.list, q = K.q.trim().toLowerCase();
  const inNow = L.staff.filter(s => s.entry && !s.exit).length, done = L.staff.filter(s => s.exit).length;
  const pend = kq.all().length;
  app.innerHTML = '<div class="kbar"><img class="wm" src="logo.svg" alt="Bike Surgeon"><h1>Attendance<small>' + dLabel(L.date) + ' · ' + inNow + ' in · ' + done + ' left · ' + L.staff.length + ' staff</small></h1>' +
    '<span id="place" class="chip">Finding location…</span><span class="clock" id="clock"></span></div>' +
    (pend ? '<div class="banner b">' + pend + ' saved offline. Will send when internet is back.</div>' : '') +
    '<input class="search" id="q" placeholder="Search your name" value="' + esc(K.q) + '" autocomplete="off">' +
    '<div class="grid">' + L.staff.filter(s => !q || s.name.toLowerCase().includes(q)).map(s => {
      let cls = '', st = 'Not marked';
      if (s.next === 'leave') st = 'Leave';
      else if (s.exit) { cls = 'done'; st = 'Out ' + t12(s.exit); }
      else if (s.next === 'lunch_in') { cls = 'lunch'; st = 'At lunch'; }
      else if (s.entry) { cls = 'in'; st = 'In ' + t12(s.entry) + (s.late ? ' · late' : ''); }
      else if (s.week_off) st = 'Week off';
      if (!s.face) st = s.face_open ? 'Register face' : 'Face not registered';
      return '<div class="st ' + cls + '" data-id="' + s.id + '">' + avatar(s) + '<b>' + esc(s.name) + '</b><small>' + esc(s.department) + '</small>' +
        '<span class="chip ' + (cls === 'in' ? 'g' : cls === 'lunch' ? 'o' : !s.face ? 'r' : '') + '">' + esc(st) + '</span></div>';
    }).join('') + '</div>' +
    '<div class="kfoot">Staff link for leave and profile: <b>' + esc(location.host + location.pathname.replace(/[^/]*$/, '')) + 'me/</b><br><button id="off">Turn off this screen</button></div>';
  $('#q').oninput = e => { K.q = e.target.value; const pos = e.target.selectionStart; draw(); const i = $('#q'); i.focus(); i.setSelectionRange(pos, pos); };
  document.querySelectorAll('.st').forEach(c => c.onclick = () => openStaff(L.staff.find(s => s.id == c.dataset.id)));
  $('#off').onclick = () => {
    modal('<h2>Turn off this screen?</h2><p>Staff cannot mark here until a manager turns it on again.</p><button class="btn dark" id="yo">Turn off</button><button class="btn out" onclick="closeModal()">Cancel</button>');
    $('#yo').onclick = async () => { try { await kapi('off'); } catch (e) {} K.token = ''; store.set('bs_kiosk', ''); closeModal(); draw(); };
  };
  tick(); placeChip(); loadPhotos();
}
/* profile photos: fetched once with the screen key, kept in memory */
const PH = {};
function avatar(s, big) {
  const u = s.photo && PH[s.id + ':' + s.photo];
  return '<div class="av' + (big ? ' big' : '') + '" data-ph="' + s.id + '">' + (u ? '<img src="' + u + '" alt="">' : esc(s.name.trim().charAt(0).toUpperCase())) + '</div>';
}
async function loadPhotos() {
  for (const s of (K.list ? K.list.staff : [])) {
    const k = s.id + ':' + s.photo;
    if (!s.photo || PH[k] !== undefined) continue;
    PH[k] = null;
    try {
      const r = await fetch('api/kiosk.php?a=photo&user_id=' + s.id + '&v=' + s.photo, { credentials: 'same-origin', headers: { 'X-App': 'bs-att', 'X-Kiosk': K.token } });
      if (!r.ok) continue;
      PH[k] = URL.createObjectURL(await r.blob());
      document.querySelectorAll('[data-ph="' + s.id + '"]').forEach(el => { el.innerHTML = '<img src="' + PH[k] + '" alt="">'; });
    } catch (e) { delete PH[k]; return; }
  }
}
function tick() { const c = $('#clock'); if (c) c.textContent = new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }); }

function openStaff(s) {
  const btn = (a, l, cl = '') => '<button class="btn ' + cl + '" data-a="' + a + '">' + l + '</button>';
  let body = '';
  if (!s.face) body = s.face_open ? '<p>Register your face once. 3 photos: straight, one side, other side. Good light, no helmet or mask.</p>' + btn('register', 'Register face')
    : '<div class="banner r">Face not registered. Manager: Admin panel > Staff > ' + esc(s.name) + ' > Open face registration.</div>';
  else if (s.next === 'entry') body = btn('entry', 'Mark Entry');
  else if (s.next === 'exit') body = (s.lunch_out ? '' : btn('lunch_out', 'Lunch', 'out')) + btn('exit', 'Mark Exit');
  else if (s.next === 'lunch_in') body = btn('lunch_in', 'Back from lunch');
  else if (s.next === 'leave') body = '<div class="banner b">On leave today.</div>';
  else body = '<div class="banner b">Day done. Out at ' + t12(s.exit) + '.</div>';
  modal('<div class="center">' + avatar(s, 1) + '</div><h2 class="center">' + esc(s.name) + '</h2><p class="muted center">' + esc(s.department) + (s.shift ? ' · ' + esc(s.shift) : '') + (s.entry ? ' · In ' + t12(s.entry) : '') + (s.lunch_out ? ' · Lunch ' + t12(s.lunch_out) + (s.lunch_in ? '–' + t12(s.lunch_in) : '') : '') + '</p>' +
    body + '<button class="btn out" onclick="closeModal()">Close</button>');
  document.querySelectorAll('#modal [data-a]').forEach(b => b.onclick = () => { closeModal(); b.dataset.a === 'register' ? register(s) : markK(s, b.dataset.a); });
}

async function markK(s, action) {
  if (S.busy) return; S.busy = true;
  const names = { entry: 'Entry', lunch_out: 'Lunch out', lunch_in: 'Back from lunch', exit: 'Exit' };
  try {
    const posP = getPos();
    const f = await faceCapture('mark', s.name + ' · ' + names[action]);
    const p = await posP;
    const data = { user_id: s.id, action, descriptor: f.descriptor, blink: f.blink, photo: f.photo, lat: p ? p.lat : null, lon: p ? p.lon : null, acc: p ? p.acc : null };
    try {
      const r = await kapi('mark', data);
      if (r.popup) modal('<h2>' + esc(s.name) + ': ' + esc(r.popup.title) + '</h2><p>' + esc(r.popup.text) + '</p><p class="muted">' + esc(r.message) + '</p><button class="btn" onclick="closeModal()">OK</button>');
      else { modal('<div class="center"><div style="font-size:56px">✓</div><h2>' + esc(s.name) + '</h2><p>' + esc(r.message) + '</p></div>'); setTimeout(closeModal, 2500); }
      K.q = ''; load();
    } catch (e) {
      if (e.offline) { const q = kq.all(); q.push({ ...data, name: s.name, offline: 1, client_time: localStamp() }); kq.save(q); toast('No internet. Saved, will send automatically.'); draw(); }
      else if (e.data && e.data.early) modal('<h2>Shift not over</h2><p>' + esc(e.message) + '</p><p class="muted">Ask your manager on the staff link (me/) for early exit.</p><button class="btn" onclick="closeModal()">OK</button>');
      else toast(s.name + ': ' + e.message, true);
    }
  } catch (e) { if (e.message !== 'cancel') toast(e.message, true); }
  finally { S.busy = false; }
}

async function register(s) {
  try {
    const got = await faceCapture('register', 'Face registration · ' + s.name);
    const r = await kapi('face_register', { user_id: s.id, descriptors: got.map(g => g.descriptor), photos: got.map(g => g.photo) });
    toast(r.message); load();
  } catch (e) { if (e.message !== 'cancel') toast(e.message, true); }
}

async function load() {
  if (!K.token) return draw();
  try { K.list = await kapi('list'); S.blink = K.list.checks.blink; S.office = K.list.office; store.set('bs_klist', K.list); }
  catch (e) { if (e.offline) { K.list = K.list || store.get('bs_klist', null); toast('No internet', true); } else if (K.token) toast(e.message, true); }
  draw();
}

(function start() {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  load(); syncK();
  if (K.token) { startGps(); loadModels().catch(() => {}); }
  setInterval(tick, 15000);
  setInterval(() => { if (!S.busy && $('#modal').hidden && document.activeElement?.id !== 'q') load(); }, 60000);
})();
