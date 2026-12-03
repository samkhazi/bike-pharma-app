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

/* Sam 1 Dec: "a web app you download: opens fast, smooth, no Chrome link on top". Chrome installs this page as its own app
   (manifest.json: its own icon on the home screen, its own window with no address bar). The button shows only in the
   browser: not in the installed app, not in the Android app. */
const PWA = { ev: null };
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); PWA.ev = e; });
window.addEventListener('appinstalled', () => { PWA.ev = null; toast('Installed. Open "Attendance" from the home screen.'); draw(); });
const inApp = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true || /; wv\)/.test(navigator.userAgent);
const installBtn = () => inApp() ? '' : '<button type="button" class="chip y inst">Install app</button>';
async function install() {
  if (PWA.ev) { const ev = PWA.ev; PWA.ev = null; try { await ev.prompt(); await ev.userChoice; } catch (e) { /* closed */ } return; }
  modal('<h2>Install the app</h2><p>In Chrome: tap the menu <b>⋮</b> (top right), then <b>Add to Home screen</b> and <b>Install</b>.</p>' +
    '<p class="muted">It opens from the home screen in its own window, with no Chrome address bar. If Chrome shows <b>Open in app</b>, it is already installed.</p>' +
    '<button class="btn" onclick="closeModal()">OK</button>');
}

function draw() {
  const app = $('#app');
  if (!K.token) {
    app.innerHTML = '<div class="center mt"><img class="wm big" src="logo.svg" alt="Bike Surgeon" style="margin:24px auto 12px"><h2 class="t">Shop attendance screen</h2>' +
      '<p class="muted">Turn on this phone / tablet once with an owner, HR or manager login. After that all staff mark here with their face.</p>' + installBtn() + '</div>' +
      '<form id="af" style="max-width:420px;margin:0 auto"><label>Admin mobile or email</label><input name="login" required autocomplete="username"><label>Password</label><input name="password" type="password" required autocomplete="current-password">' +
      '<label>Screen name</label><input name="name" placeholder="Shop counter tablet"><button class="btn mt">Turn on this screen</button></form>' +
      '<p class="center"><a href="me/">Staff: see your days and ask for leave →</a></p>';
    document.querySelectorAll('.inst').forEach(x => x.onclick = install);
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
    installBtn() + '<span id="place" class="chip">Finding location…</span><span class="clock" id="clock"></span></div>' +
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
  document.querySelectorAll('.inst').forEach(x => x.onclick = install);
  $('#off').onclick = () => {
    modal('<h2>Turn off this screen?</h2><p>Staff cannot mark here until a manager turns it on again.</p><button class="btn dark" id="yo">Turn off</button><button class="btn out" onclick="closeModal()">Cancel</button>');
    $('#yo').onclick = async () => { try { await kapi('off'); } catch (e) {} K.token = ''; store.set('bs_kiosk', ''); closeModal(); draw(); };
  };
  tick(); placeChip(); loadPhotos();
}
/* profile photos (small, 192 px): shown at once from this phone's own copy; the missing ones are fetched 6 at a time
   with the screen key and kept on the phone (Sam 30 Nov: "very fast open, all the photos") */
const PH = {}, PHC = 'bs-att-photos-1';
let phBusy = false;
function avatar(s, big) {
  const u = s.photo && PH[s.id + ':' + s.photo];
  return '<div class="av' + (big ? ' big' : '') + '" data-ph="' + s.id + '">' + (u ? '<img src="' + u + '" alt="">' : esc(s.name.trim().charAt(0).toUpperCase())) + '</div>';
}
async function loadPhotos() {
  if (phBusy || !K.list || !K.token) return;
  phBusy = true;
  try {
    const key = s => new URL('api/kiosk.php?a=photo&user_id=' + s.id + '&v=' + s.photo + '&s=192', location.href).href;
    const show = (s, blob) => {
      const k = s.id + ':' + s.photo; PH[k] = URL.createObjectURL(blob);
      document.querySelectorAll('[data-ph="' + s.id + '"]').forEach(el => { el.innerHTML = '<img src="' + PH[k] + '" alt="">'; });
    };
    let cache = null;
    try { cache = window.caches ? await caches.open(PHC) : null; } catch (e) { cache = null; }
    const want = K.list.staff.filter(s => s.photo && PH[s.id + ':' + s.photo] === undefined), miss = [];
    await Promise.all(want.map(async s => {
      let hit = null;
      try { hit = cache ? await cache.match(key(s)) : null; } catch (e) { hit = null; }
      if (hit) show(s, await hit.blob()); else miss.push(s);
    }));
    let i = 0;
    const one = async () => {
      while (i < miss.length) {
        const s = miss[i++];
        try {
          const r = await fetch(key(s), { credentials: 'same-origin', headers: { 'X-App': 'bs-att', 'X-Kiosk': K.token } });
          if (!r.ok) { PH[s.id + ':' + s.photo] = null; continue; }
          if (cache) { try { await cache.put(key(s), r.clone()); } catch (e) { /* phone full: only in memory */ } }
          show(s, await r.blob());
        } catch (e) { /* no internet: tried again with the next list */ }
      }
    };
    await Promise.all([one(), one(), one(), one(), one(), one()]);
    // old photos and staff no more on the list: off the phone
    if (cache) {
      const keep = new Set(K.list.staff.filter(s => s.photo).map(key));
      for (const rq of await cache.keys()) if (!keep.has(rq.url)) cache.delete(rq);
    }
  } catch (e) { /* the photos wait for the next list */ }
  finally { phBusy = false; }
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
  let data = null;
  try {
    // the shop's tablet stays at the shop: its place from the last 10 minutes is good, and the mark waits at most 5 s
    // more for a new one (Sam 1 Dec: "mark at once")
    const posP = getPos(10 * 60000);
    const r = await faceCapture('mark', s.name + ' · ' + names[action], async f => {
      const p = await Promise.race([posP, wait5()]) || S.pos;
      data = { user_id: s.id, action, descriptor: f.descriptor, descriptors: f.descriptors, blink: f.blink, photo: f.photo, lat: p ? p.lat : null, lon: p ? p.lon : null, acc: p ? p.acc : null };
      return kapi('mark', data);
    });
    if (r.popup) modal('<h2>' + esc(s.name) + ': ' + esc(r.popup.title) + '</h2><p>' + esc(r.popup.text) + '</p><p class="muted">' + esc(r.message) + '</p><button class="btn" onclick="closeModal()">OK</button>');
    else { modal('<div class="center"><div style="font-size:56px">✓</div><h2>' + esc(s.name) + '</h2><p>' + esc(r.message) + '</p></div>'); setTimeout(closeModal, 2500); }
    K.q = ''; load();
  } catch (e) {
    if (e.message === 'cancel') { /* closed */ }
    else if (e.offline && data) { const q = kq.all(); q.push({ ...data, name: s.name, offline: 1, client_time: localStamp() }); kq.save(q); toast('No internet. Saved, will send automatically.'); draw(); }
    else if (e.data && e.data.early) modal('<h2>Shift not over</h2><p>' + esc(e.message) + '</p><p class="muted">Ask your manager on the staff link (me/) for early exit.</p><button class="btn" onclick="closeModal()">OK</button>');
    else if (e.data && e.data.retry) noMatch(s, action, e.data.again || '', !!e.data.other);   // 3 tries did not match
    else toast((e.data ? s.name + ': ' : '') + e.message, true);
  }
  finally { S.busy = false; }
}
const wait5 = () => new Promise(r => setTimeout(() => r(null), 5000));

/* Sam 2 Dec 1:45 pm: the face did not match 3 times (an old photo, a new beard, bad light): Register face again here, the same
   3 photos as a registration, the new face saved and the mark made at once; next time it matches by itself. Once a day for
   each staff (the server says again: 'ok', or 'used' when done today already); each one is in Admin > GPS security with the
   new photo and the saved one. */
const ACT_NAMES = { entry: 'Entry', lunch_out: 'Lunch out', lunch_in: 'Back from lunch', exit: 'Exit' };
function noMatch(s, action, again, other) {
  // Sam 3 Dec: a face that is another staff's is never marked, and has no Register face again
  if (other) {
    modal('<div class="center">' + avatar(s, 1) + '</div><h2 class="center">This is not ' + esc(s.name) + '</h2>' +
      '<p class="center muted">This face looks like another staff. Tap your own name. Every try is in Admin > GPS security with its photo.</p>' +
      '<button class="btn out" data-x="try">Try again</button><button class="btn out" data-x="close">Close</button>');
    document.querySelectorAll('#modal [data-x]').forEach(b => b.onclick = () => { closeModal(); if (b.dataset.x === 'try') markK(s, action); });
    return;
  }
  const top = '<div class="center">' + avatar(s, 1) + '</div><h2 class="center">' + esc(s.name) + ': face did not match</h2>';
  const body = again === 'used'
    ? '<div class="banner r">The face was registered again today already. Manager: Admin panel > Staff > ' + esc(s.name) + ' > Open face registration.</div>'
    : '<p class="center muted">3 tries did not match the saved face. An old photo, a new beard or bad light can do this.</p>' +
      (again === 'ok' ? '<button class="btn" data-x="again">Register face again</button><p class="center"><small class="muted">3 photos, about 10 seconds. The new face is saved and ' + ACT_NAMES[action] + ' is marked at once.</small></p>' : '');
  modal(top + body + '<button class="btn out" data-x="try">Try again</button><button class="btn out" data-x="close">Close</button>' +
    (again === 'ok' ? '<p class="center"><small class="muted">Once a day for each staff. Every new face goes to Admin > GPS security with its photo.</small></p>' : ''));
  document.querySelectorAll('#modal [data-x]').forEach(b => b.onclick = () => {
    closeModal();
    if (b.dataset.x === 'again') faceAgain(s, action); else if (b.dataset.x === 'try') markK(s, action);
  });
}
async function faceAgain(s, action) {
  if (S.busy) return; S.busy = true;
  try {
    const posP = getPos(10 * 60000);
    const got = await faceCapture('register', 'Face again · ' + s.name);
    modal('<div class="center">' + avatar(s, 1) + '<h2>' + esc(s.name) + '</h2><p class="muted">Saving the new face…</p></div>');
    const p = await Promise.race([posP, wait5()]) || S.pos;
    const r = await kapi('face_again', { user_id: s.id, action, descriptors: got.map(g => g.descriptor), photos: got.map(g => g.photo), lat: p ? p.lat : null, lon: p ? p.lon : null, acc: p ? p.acc : null });
    const next = '<p class="muted">Next time the new face matches by itself, no button needed.</p>';
    if (r.popup) modal('<h2>' + esc(s.name) + ': ' + esc(r.popup.title) + '</h2><p>' + esc(r.popup.text) + '</p><p>New face saved. ' + esc(r.message) + '</p>' + next + '<button class="btn" onclick="closeModal()">OK</button>');
    else { modal('<div class="center"><div style="font-size:56px">✓</div><h2>' + esc(s.name) + '</h2><p>New face saved. ' + esc(r.message) + '</p>' + next + '</div>'); setTimeout(closeModal, 3500); }
    K.q = ''; load();
  } catch (e) {
    if (e.message === 'cancel') return;
    closeModal();
    const d = e.data || {}, saved = d.face_saved ? 'New face saved. ' : '';
    if (d.again === 'used') noMatch(s, action, 'used');
    else if (d.early) modal('<h2>Shift not over</h2><p>' + esc(saved + e.message) + '</p><p class="muted">Ask your manager on the staff link (me/) for early exit.</p><button class="btn" onclick="closeModal()">OK</button>');
    else toast(s.name + ': ' + saved + (e.offline ? 'No internet. Try again when it is back.' : e.message), true);
    if (saved) load();
  }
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
  // the last list on this phone at once (opens fast); the fresh one from the server replaces it in a moment
  if (!K.list) { const c = store.get('bs_klist', null); if (c && c.staff && c.checks) { K.list = c; S.blink = c.checks.blink; S.office = c.office; draw(); } }
  try { K.list = await kapi('list'); S.blink = K.list.checks.blink; S.office = K.list.office; store.set('bs_klist', K.list); }
  catch (e) { if (e.offline) { K.list = K.list || store.get('bs_klist', null); toast('No internet', true); } else if (K.token) toast(e.message, true); }
  draw();
}

(function start() {
  // the staff list and photos first; the face tool and the offline copy a moment later (they take the phone's power and data)
  load().finally(() => setTimeout(() => {
    if (K.token) loadModels().catch(() => {});
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  }, 1500));
  syncK();
  if (K.token) startGps();
  setInterval(tick, 15000);
  setInterval(() => { if (!S.busy && $('#modal').hidden && document.activeElement?.id !== 'q') load(); }, 60000);
})();
