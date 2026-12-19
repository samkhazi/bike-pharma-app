// The pickups of the Service floor (Sam, 29 Nov 2026: "Rihan ka pickup portal"): the customer app's home pickups, drawn in
// live.js's frame and saved by server/pickup.js:
//   popup      a new home pickup pops up with a bell (the pickup login, the advisors, the owner); the pickup login accepts it
//   bell       on the pickup login's page the bell rings again every 20 s while a home pickup waits for him (Sam, 30 Nov
//              22:06 IST: "it should keep ringing in Rihan's portal, so he remembers the booking"), until he accepts it
//   Pickups    waiting ones (Accept), his own (Start opens Google Maps; at the customer's place the customer's code = picked up:
//              the box opens only within the server's distance of the booking's map point, Sam 1 Dec), today's picked up ones
//              (the advisors: Make job card), and where the pickup is now (a Google map, while his page is open)
//   bookings   Make job card on an online booking (live.js's Online bookings page): New job card with its name and mobile number
'use strict';
(() => {
const B = window.BSF;
if (!B) return;
const { esc, ic, pill, toast, card } = B;
const R = () => { if (B.ui.route !== 'new' && !B.hold()) B.render(); };

// ---------------- state ------------------------------------------------------------------------------------------------------------
let PK = null, PKERR = '', PKSEQ = 0, LAST = 0, SAVING = '';
const CODE = {};          // booking -> the code being typed
const OPEN = { old: false };
let QUEUE = [];           // the new home pickups of the popup, newest first
let MAPBK = 0;            // the booking whose map is open
const isHome = b => String(b.pick || '').trim().toLowerCase() === 'home';
const pkOf = id => (PK && PK.list && PK.list[id]) || null;
const active = p => !!p && ['accepted', 'started', 'picked'].includes(p.st);
const open = b => b.f === 'pending' || b.f === 'confirmed';
// a box of these pages is in use: nothing is drawn again under the fingers
const before = B.hold;
B.hold = () => !!(before && before()) || (() => { const a = document.activeElement; return !!(a && a.closest && a.closest('.pkf') && a.tagName === 'INPUT'); })();

async function pkLoad() {
  const seq = ++PKSEQ;
  try {
    const d = await B.api('GET', '/pk');
    if (seq !== PKSEQ) return;
    const was = JSON.stringify(PK && PK.list), badge = B.pkBadge().join();
    PK = d; PKERR = ''; LAST = Date.now();
    share(); drawPop(); drawMap();
    if (JSON.stringify(d.list) !== was || B.pkBadge().join() !== badge) R();
  } catch (e) { if (seq === PKSEQ) { const first = !PK && !PKERR; PKERR = e.message; if (first) R(); } }
}
setInterval(() => {
  if (!B.ui.authed || !B.pkOn() || document.hidden || B.isMech()) return;
  if (B.ui.route === 'pickups' || B.ui.route === 'bookings' || B.isPick() || MAPBK || Date.now() - LAST >= 15000) pkLoad();
  if (B.isPick()) resend();
}, 4000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && B.ui.authed && B.pkOn()) pkLoad(); share(); });

// the home pickups waiting for the pickup login: open, not accepted; old ones (made and booked for 3 days ago or before) apart
function waitingAll() {
  const D = B.data();
  if (!D || !D.bookings) return [];
  return D.bookings.filter(b => isHome(b) && open(b) && !active(pkOf(b.id)));
}
const fresh = b => { const d3 = B.ymdOf(B.nowMs() - 3 * 864e5); return (b.sched || '') >= d3 || (b.at || '').slice(0, 10) >= d3; };
B.pkBadge = () => { const n = PK ? waitingAll().filter(fresh).length : 0; return [n ? String(n) : '', n > 0]; };

// ---------------- the popup of a new home pickup, with a bell --------------------------------------------------------------------
// A browser plays sounds only after a tap on the page: the first tap switches the bell on (the pickup login sees a button
// for it until then).
let AC = null, RUNG = 0, OFFBOX = false;   // RUNG: when the bell last rang; OFFBOX: the "bell is off" box is on the page
const CAN_SOUND = !!(window.AudioContext || window.webkitAudioContext);
function unlock() {
  try {
    if (!AC) { const A = window.AudioContext || window.webkitAudioContext; if (A) { AC = new A(); AC.onstatechange = () => { if (B.isPick() && B.ui.route === 'pickups') R(); }; } }
  } catch { AC = null; }
  try { if (AC && AC.state !== 'running') { const r = AC.resume(); if (r && r.catch) r.catch(() => {}); } } catch { /* not now */ }
}
// (a phone counts a tap only when the finger lifts: touchend and click, not touchstart)
['pointerdown', 'pointerup', 'click', 'keydown', 'touchstart', 'touchend'].forEach(t => document.addEventListener(t, unlock, { passive: true }));
const soundOn = () => !!AC && AC.state === 'running';
// one strike of a bell: its note and a short higher ring above it
function strike(t, f, vol) {
  const o = AC.createOscillator(), g = AC.createGain(), o2 = AC.createOscillator(), g2 = AC.createGain();
  o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2.76;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
  g2.gain.setValueAtTime(0.0001, t); g2.gain.exponentialRampToValueAtTime(vol * 0.3, t + 0.01); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  o.connect(g); g.connect(AC.destination); o2.connect(g2); g2.connect(AC.destination);
  o.start(t); o.stop(t + 1.35); o2.start(t); o2.stop(t + 0.5);
}
// ding-dong, twice; only while the browser plays sounds (rings kept for later would all sound at once after the tap);
// true when it rang. A sound just switched on starts a moment later: one more try then.
function bell(again) {
  try {
    if (!AC) unlock();   // a page that had a tap before may play at once
    if (!soundOn()) { if (!again && AC) setTimeout(() => bell(true), 400); return false; }
    const t0 = AC.currentTime + 0.05;
    for (let i = 0; i < 2; i++) { strike(t0 + i * 1.1, 1318.5, 0.5); strike(t0 + i * 1.1 + 0.45, 1046.5, 0.45); }
    RUNG = Date.now(); return true;
  } catch { return false; /* no sound on this browser */ }
}
const store = { get(k) { try { const v = localStorage.getItem(k); return v === null ? null : +v; } catch { return MEM[k] ?? null; } }, set(k, v) { try { localStorage.setItem(k, String(v)); } catch { MEM[k] = v; } } };
const MEM = {};
const TITLE = document.title;
// live.js after each new read of the bookings: the home pickups that came since this page saw the last booking
B.afterPoll = D => {
  if (!D || !D.has || !D.has.bk || !B.pkOn() || B.isMech()) return;
  const me = B.me(), key = 'bs-pk-seen-' + String((me && me.phone) || ''), max = D.bookings.reduce((m, b) => Math.max(m, b.id), 0);
  const seen = store.get(key);
  if (seen === null || !Number.isFinite(seen)) { store.set(key, max); return; }   // the first time on this browser: nothing old pops up
  if (max <= seen) return;
  store.set(key, max);
  const nw = D.bookings.filter(b => b.id > seen && isHome(b) && open(b)).sort((a, b) => b.id - a.id);
  if (!nw.length) return;
  QUEUE = [...nw, ...QUEUE.filter(q => !nw.some(n => n.id === q.id))].slice(0, 6);
  drawPop(); bell();
  if (!PK) pkLoad();
};
// the pickup login: the bell again every 20 s while a home pickup waits for him (made or booked for in the last 3 days, and
// not booked for a day already gone), until he accepts it or it is cancelled or closed; the tab's title says how many
const ringing = () => (B.ui.authed && B.pkOn() && B.isPick() && PK ? waitingAll().filter(b => fresh(b) && (!b.sched || b.sched >= B.todayYmd())) : []);
// the tab's title without the popup: how many pickups wait for the pickup login, or the page's own
function tabTitle() {
  if (document.getElementById('pkpop')) return;
  const n = ringing().length, t = n ? `🔔 ${n} pickup${n === 1 ? '' : 's'} waiting · ${TITLE}` : TITLE;
  if (document.title !== t) document.title = t;
}
setInterval(() => {
  const n = ringing().length;
  tabTitle();
  if (n && Date.now() - RUNG >= (B.pkRingMs || 20000)) bell();   // (with the sound off: tried every second, rings at the tap)
  if (OFFBOX && soundOn()) R();   // the box goes as soon as the bell can play (a browser may not say when it starts)
}, 1000);
function row(a, b) { return b ? `<div class="row2"><span>${a}</span><span>${b}</span></div>` : ''; }
function drawPop() {
  let el = document.getElementById('pkpop');
  const D = B.data();
  // a pickup accepted or closed meanwhile leaves the popup by itself (for the one who did not accept it, after a look)
  QUEUE = QUEUE.map(q => (D && D.bookings.find(b => b.id === q.id)) || q).filter(q => open(q) || q.id === (QUEUE[0] && QUEUE[0].id));
  if (!QUEUE.length || !B.ui.authed) { if (el) el.remove(); tabTitle(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'pkpop'; el.className = 'scrim pkscrim'; document.body.appendChild(el); }
  const b = QUEUE[0], p = pkOf(b.id), pick = B.isPick(), done = active(p) || !open(b);
  document.title = '🔔 New pickup · ' + TITLE;
  el.innerHTML = `<div class="modal pkpop" role="dialog" aria-modal="true" aria-labelledby="pkpopT">
   <div class="between"><h2 id="pkpopT" class="pkpop-h">🔔 New home pickup</h2>${pill('Booking #' + b.id, 'yel')}</div>
   <div class="bk">
    <div class="between"><b>${esc(b.n || 'Customer')}</b>${done ? pill(active(p) ? `Accepted${p.by ? ' by ' + p.by : ''}` : b.f === 'cancelled' ? 'Cancelled' : 'Closed', active(p) ? 'green' : 'gray') : pill('Waiting', 'orange')}</div>
    ${row('Service', esc(b.type))}${row('Bike', esc(b.bike))}${row('Booked for', esc(B.when(b.sched, false) || b.sched))}${row('Came', esc(B.when(b.at)))}${row('Address', esc(b.addr))}
    ${b.note ? `<div class="pre">${esc(b.note)}</div>` : ''}</div>
   ${QUEUE.length > 1 ? `<p class="note"><b>${QUEUE.length - 1}</b> more new ${QUEUE.length === 2 ? 'pickup' : 'pickups'} after this one.</p>` : ''}
   <div class="row pkpop-acts">${pick && !done ? `<button class="btn pri" data-pk="acc" data-id="${b.id}" data-pop="1" ${SAVING ? 'disabled' : ''}>${ic('check')}Accept pickup</button><button class="btn" data-pk="close">Later</button>`
    : `<button class="btn pri" data-pk="see">${ic('bike')}See the pickups</button><button class="btn" data-pk="close">OK</button>`}</div></div>`;
}

// ---------------- where the pickup is: a Google map (advisors and owner) ---------------------------------------------------------
const mapsTo = b => b && b.lat !== undefined ? `https://www.google.com/maps/dir/?api=1&destination=${+b.lat},${+b.lng}&travelmode=two-wheeler`
  : b && b.addr ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(b.addr)}&travelmode=two-wheeler` : '';
let MAPSRC = '';
function drawMap() {
  let el = document.getElementById('pkmap');
  const D = B.data(), b = MAPBK && D ? D.bookings.find(x => x.id === MAPBK) : null, p = pkOf(MAPBK);
  if (!b || !p || !p.loc || !B.ui.authed) { if (el) el.remove(); MAPBK = 0; MAPSRC = ''; return; }
  const L = p.loc, from = `${L.lat},${L.lng}`, to = b.lat !== undefined ? `${+b.lat},${+b.lng}` : '';
  const src = to ? `https://maps.google.com/maps?saddr=${from}&daddr=${to}&output=embed` : `https://maps.google.com/maps?q=${from}&z=15&output=embed`;
  const link = to ? `https://www.google.com/maps/dir/?api=1&origin=${from}&destination=${to}&travelmode=two-wheeler` : `https://www.google.com/maps?q=${from}`;
  if (!el) {
    el = document.createElement('div'); el.id = 'pkmap'; el.className = 'scrim pkscrim';
    el.innerHTML = `<div class="modal wide pkmapbox" role="dialog" aria-modal="true" aria-labelledby="pkmapT"><div class="between"><h2 id="pkmapT" class="pkpop-h"></h2><button class="btn" data-pk="mapx">Close</button></div>
     <p class="note pkmap-sub"></p><div class="pkmap-frame"><iframe title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></div><div><a class="btn" target="_blank" rel="noopener">${ic('map')}Open in Google Maps</a></div></div>`;
    document.body.appendChild(el);
  }
  el.querySelector('#pkmapT').textContent = `${p.by || 'Pickup'} · booking #${b.id} · ${b.n || 'Customer'}`;
  el.querySelector('.pkmap-sub').innerHTML = locLine(b, p);
  el.querySelector('a.btn').href = link;
  // the map is loaded again only when he moved (about 30 m), not with each look
  const fr = el.querySelector('iframe'), moved = !MAPSRC || (() => { const m = /saddr=([-\d.]+),([-\d.]+)|q=([-\d.]+),([-\d.]+)/.exec(MAPSRC); const la = +(m[1] || m[3]), ln = +(m[2] || m[4]); return Math.abs(la - L.lat) > 0.0003 || Math.abs(ln - L.lng) > 0.0003; })();
  if (moved) { MAPSRC = src; fr.src = src; }
}
const km = (a, b) => { const t = x => x * Math.PI / 180, dLa = t(b.lat - a.lat), dLn = t(b.lng - a.lng), h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLn / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
const nearM = () => (PK && PK.near) || 300;
const farS = m => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
// reached the customer: within nearM, the phone's accuracy (up to 100 m) counted in his favour (shown only; the code box is open anyway)
const reachedM = (m, acc) => m - Math.min(acc > 0 ? acc : 0, 100) <= nearM();
const ptOf = b => (b && b.lat !== undefined ? { lat: +b.lat, lng: +b.lng } : null);
// the floor: his last location (2 minutes old at most) is at the customer's place
const atPlace = (b, p) => {
  const pt = ptOf(b);
  if (!pt || !p || !p.loc) return false;
  const age = B.nowMs() - B.ms(p.loc.at);
  return Number.isFinite(age) && age < 120000 && reachedM(km(p.loc, pt) * 1000, p.loc.acc || 0);
};
const agoS = at => { const s = (B.nowMs() - B.ms(at)) / 1000; return !Number.isFinite(s) ? '' : s < 60 ? `${Math.max(0, Math.round(s))} s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : B.when(at); };
function locLine(b, p) {
  if (!p.loc) return 'No location yet: it comes while the pickup page is open on his phone.';
  const d = b.lat !== undefined ? km(p.loc, { lat: +b.lat, lng: +b.lng }) : null;
  return `📍 Location <b>${esc(agoS(p.loc.at))}</b>${d !== null ? ` · <b>${d < 1 ? Math.round(d * 1000) + ' m' : d.toFixed(1) + ' km'}</b> from the customer` : ''}${p.loc.acc ? ` · within ${Math.round(p.loc.acc)} m` : ''}`;
}

// ---------------- his location while the page is open (the pickup login, a pickup on the way) -----------------------------------
let WATCH = null, FIX = null, SENT = 0, SENDING = false, LOCERR = '', HERE = '';
// for each pickup on the way: reached (1), not yet (0), no map point (2)
function hereKey() {
  const D = B.data();
  if (!D || !FIX) return '';
  return Object.entries((PK && PK.list) || {}).filter(([, p]) => p.st === 'started').map(([id]) => {
    const pt = ptOf(D.bookings.find(x => x.id === +id));
    return `${id}:${pt ? (reachedM(km(FIX, pt) * 1000, FIX.acc) ? 1 : 0) : 2}`;
  }).join();
}
const going = () => Object.values((PK && PK.list) || {}).some(p => p.st === 'started');
function share() {
  const want = B.isPick() && B.pkOn() && going() && !document.hidden && !!navigator.geolocation;
  if (want && WATCH === null) {
    WATCH = navigator.geolocation.watchPosition(pos => {
      LOCERR = ''; FIX = { lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy, t: Date.now() }; send1();
      // reached or left the customer's place: the workshop learns it now, his page shows it now
      const k = hereKey(); if (k !== HERE) { HERE = k; send1(true); if (B.ui.route === 'pickups') R(); }
    },
      e => { const was = LOCERR; LOCERR = e.code === 1 ? 'Location is blocked: allow location for this page in the browser (the lock or ⓘ next to the address).' : "No location yet: keep the phone's location (GPS) on."; if (was !== LOCERR) R(); },
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
  } else if (!want && WATCH !== null) { navigator.geolocation.clearWatch(WATCH); WATCH = null; }
}
async function send1(force) {
  if (!FIX || SENDING || (!force && Date.now() - SENT < 15000)) return;
  const ids = Object.entries((PK && PK.list) || {}).filter(([, p]) => p.st === 'started').map(([id]) => id);
  if (!ids.length) return;
  SENDING = true;
  try { for (const id of ids) await B.api('POST', `/pk/${id}/loc`, { lat: FIX.lat, lng: FIX.lng, acc: FIX.acc }); SENT = Date.now(); if (B.ui.route === 'pickups') R(); }
  catch { /* the next fix tries again */ }
  finally { SENDING = false; }
}
// standing still gives no new fix: the last one again after 30 s, while it is less than a minute old
function resend() { if (FIX && Date.now() - FIX.t < 60000 && Date.now() - SENT >= 30000) send1(true); }

// ---------------- the Pickups page -----------------------------------------------------------------------------------------------
function acts(b, p) {
  const id = b.id, dis = SAVING ? 'disabled' : '';
  if (B.isPick()) {
    if (!active(p)) return open(b) ? `<div><button class="btn pri" data-pk="acc" data-id="${id}" ${dis}>${ic('check')}Accept pickup</button></div>` : '';
    if (p.st === 'picked') return '';
    // Sam 19 Dec 2026 6:36 PM IST: the code box is open as soon as he has accepted (the location jumped about and kept it shut
    // at the customer's door); Start still opens Google Maps and shows the workshop where he is
    const box = `<div class="pkf row"><input class="inp mono pkcode" data-pki="code" data-id="${id}" value="${esc(CODE[id] || '')}" inputmode="numeric" maxlength="4" autocomplete="one-time-code" placeholder="Code" aria-label="The customer's 4-digit code">
     <button class="btn dark" data-pk="code" data-id="${id}" ${dis}>${ic('check')}Picked up</button></div>
     ${p.locked ? '<small><b class="tone-red">Too many wrong codes: wait a few minutes.</b></small>' : ''}`;
    if (p.st === 'accepted') return `<div><button class="btn pri" data-pk="go" data-id="${id}" ${dis}>${ic('map')}Start · Google Maps</button></div>
     <small class="muted">Press Start when you leave. At the customer's place type the 4-digit pickup code from their Bike Surgeon app.</small>${box}`;
    // on the way: where he is (for him and the workshop); the box works wherever he is
    const pt = ptOf(b), m = pt && FIX ? km(FIX, pt) * 1000 : null, here = !!pt && m !== null && reachedM(m, FIX.acc);
    const way = `<div class="row" style="flex-wrap:wrap"><button class="btn" data-pk="maps" data-id="${id}">${ic('map')}Open Google Maps again</button></div>
       <small class="${LOCERR ? 'tone-red' : 'muted'}">${LOCERR ? esc(LOCERR) : FIX ? `📍 Your location goes to the workshop (${SENT ? `sent ${Math.max(0, Math.round((Date.now() - SENT) / 1000))} s ago` : 'sending'}). Keep this page open.` : '📍 Finding your location… keep this page open.'}</small>`;
    const where = here ? `<small class="tone-green"><b>✓ You have reached the customer (${farS(m)}).</b> Ask for the 4-digit pickup code in their Bike Surgeon app.</small>`
      : m !== null ? `<small class="muted">${farS(m)} from the customer's map point. At their place type the 4-digit pickup code from their Bike Surgeon app.</small>`
      : "<small class=\"muted\">At the customer's place type the 4-digit pickup code from their Bike Surgeon app.</small>";
    return way + where + box;
  }
  const out = [];
  if (p && p.st === 'started' && p.loc) out.push(`<button class="btn" data-pk="map" data-id="${id}">${ic('map')}See on the map</button>`);
  if (B.njOn() && open(b) && (!p || p.st === 'picked' || !isHome(b))) out.push(`<button class="btn ${p && p.st === 'picked' ? 'pri' : ''}" data-go="new" data-param="bk${id}">${ic('plus')}Make job card</button>`);
  return out.length ? `<div class="row" style="flex-wrap:wrap">${out.join('')}</div>` : '';
}
function state(b, p) {
  const by = p && p.by ? p.by : 'The pickup';
  if (b.f === 'converted') return [p && p.jc ? `Job card #${p.jc} made` : 'Job card made', 'green'];
  if (b.f === 'cancelled') return ['Cancelled', 'gray'];
  if (!active(p)) return ['Waiting', 'orange'];
  if (p.st === 'accepted') return [`Accepted by ${by}`, 'blue'];
  // his own page: his phone's location now; the floor: the last one he sent
  const pt = ptOf(b), here = B.isPick() ? !!(pt && FIX && reachedM(km(FIX, pt) * 1000, FIX.acc)) : atPlace(b, p);
  if (p.st === 'started') return [here ? `${by} reached the customer` : `${by} on the way`, 'yel'];
  return ['Picked up', 'green'];
}
function lines(b, p) {
  if (!active(p)) return '';
  const by = p.by || 'The pickup', l = [`${esc(by)} accepted ${esc(B.when(p.acc) || '')} · the code is in the customer's app`];
  if (p.go) l.push(`On the way since ${esc(B.when(p.go))}`);
  if (p.st === 'started' && !B.isPick()) l.push(locLine(b, p));
  if (p.pick) l.push(`<b>Picked up ${esc(B.when(p.pick))}</b>${p.jc ? ` · job card <button class="link" data-go="jc" data-param="${p.jc}">#${p.jc}</button>` : b.f !== 'converted' ? ' · waiting for its job card' : ''}`);
  return `<div class="pklines">${l.map(x => `<small>${x}</small>`).join('')}</div>`;
}
function bkCard(b) {
  const p = pkOf(b.id), [st, tone] = state(b, p), tel = String(b.ph || '').replace(/[^\d+]/g, '');
  const to = mapsTo(b);
  return `<div class="bk pk ${p ? 'pk-' + p.st : ''}"><div class="between"><b>${esc(b.n || 'Customer')}</b>${pill(st, tone)}</div>
   <small class="muted">Booking #${b.id} · ${esc(b.type || 'Service')}${b.sched ? ' · for ' + esc(B.when(b.sched, false) || b.sched) : ''}</small>
   ${b.ph ? `<a class="mono" href="tel:${esc(tel)}">${ic('phone')}${esc(b.ph)}</a>` : ''}
   ${row('Bike', esc(b.bike))}${row('Address', esc(b.addr))}${b.note ? `<div class="pre">${esc(b.note)}</div>` : ''}
   ${to && (B.isPick() || !active(p)) ? `<a class="link" href="${esc(to)}" target="_blank" rel="noopener">${ic('map')}The customer's place in Google Maps</a>` : ''}
   ${lines(b, p)}${acts(b, p)}</div>`;
}
function pPickups() {
  const D = B.data(), pick = B.isPick();
  const head = sub => B.top('Pickups', sub);
  if (!B.pkOn()) return head('') + '<div class="warnbox">The pickups are not switched on yet.</div>';
  if (!D) return B.waiting('Pickups');
  if (!D.has.bk) return head('') + '<div class="warnbox">The database login cannot read the online bookings.</div>';
  if (!PK) { if (!PKERR) pkLoad(); return head('') + (PKERR ? `<div class="errbox">${esc(PKERR)}</div>` : '<section class="card"><div class="empty">Reading the pickups…</div></section>'); }
  const homes = D.bookings.filter(isHome), today = B.todayYmd();
  const now = homes.filter(b => open(b) && active(pkOf(b.id)) && pkOf(b.id).st !== 'picked').sort((a, b) => (pkOf(a.id).acc || '').localeCompare(pkOf(b.id).acc || ''));
  const wait = waitingAll().sort((a, b) => b.id - a.id), wf = wait.filter(fresh), wo = wait.filter(b => !fresh(b));
  const got = homes.filter(b => { const p = pkOf(b.id); return p && p.st === 'picked' && (open(b) || (p.pick || '').slice(0, 10) === today || (p.conv || '').slice(0, 10) === today); })
    .sort((a, b) => (pkOf(b.id).pick || '').localeCompare(pkOf(a.id).pick || ''));
  const grid = (list, empty) => list.length ? `<div class="bgrid">${list.map(bkCard).join('')}</div>` : `<div class="empty">${empty}</div>`;
  const sub = pick ? "Accept a pickup, Start opens Google Maps, at the customer's place type the code they tell you · the bell rings every 20 s while one waits"
    : 'Home pickups from the customer app · the pickup login accepts them; where he is shows while his page is open';
  const bellOff = pick && CAN_SOUND && !soundOn() ? `<div class="warnbox pkbell"><span>🔔 The booking bell is off on this phone until you tap the page.</span><button class="btn pri" data-pk="bell">Switch on the bell</button></div>` : '';
  OFFBOX = !!bellOff;
  return head(sub) + (B.warnings ? B.warnings() : '') + bellOff
    + card(pick ? 'My pickups now' : 'Pickups now', grid(now, pick ? 'No pickup accepted. Accept one below.' : 'No pickup on the way.'), now.length ? String(now.length) : '')
    + card('Waiting', grid(wf, 'No home pickup is waiting.') + (wo.length ? `<p class="note"><b>${wo.length}</b> older ${wo.length === 1 ? 'booking is' : 'bookings are'} still open (made and booked for before ${esc(B.when(B.ymdOf(B.nowMs() - 3 * 864e5), false))}). <button class="link" data-pk="old">${OPEN.old ? 'Hide them' : 'Show them'}</button></p>${OPEN.old ? grid(wo, '') : ''}` : ''), wf.length ? String(wf.length) : '')
    + (got.length ? card('Picked up', grid(got, ''), String(got.length)) : '');
}
B.routes.pickups = pPickups;

// the Online bookings page (live.js): a booking's pickup and Make job card; the mechanic manager sees only its pickup lines
B.bkLines = b => (B.pkOn() ? lines(b, pkOf(b.id)) : '');
B.bkActs = b => {
  if (!B.pkOn() || B.isPick()) return '';
  const p = pkOf(b.id);
  return lines(b, p) + acts(b, p);
};

// ---------------- events -----------------------------------------------------------------------------------------------------------
async function send(key, url, body) {
  if (SAVING) return null;
  SAVING = key; R(); drawPop();
  try { const r = await B.api('POST', url, body || {}); SAVING = ''; if (r.msg) toast(r.msg); await pkLoad(); setTimeout(() => B.poll(), 600); R(); drawPop(); return r; }
  catch (e) { SAVING = ''; toast(e.message); R(); drawPop(); return null; }
}
function bookingById(id) { const D = B.data(); return D ? D.bookings.find(b => b.id === id) : null; }
document.addEventListener('click', e => {
  const t = e.target.closest('[data-pk]');
  if (!t) { if (e.target.id === 'pkmap') { MAPBK = 0; drawMap(); } return; }
  const a = t.dataset.pk, id = Math.floor(+t.dataset.id || 0);
  switch (a) {
    case 'close': QUEUE.shift(); drawPop(); break;
    case 'bell': unlock(); setTimeout(() => { bell(); R(); }, 150); break;
    case 'see': QUEUE = []; drawPop(); B.go('pickups'); break;
    case 'old': OPEN.old = !OPEN.old; R(); break;
    case 'acc': send('acc' + id, `/pk/${id}/accept`).then(r => { if (r && t.dataset.pop) { QUEUE = QUEUE.filter(q => q.id !== id); drawPop(); B.go('pickups'); } }); break;
    case 'go': { const url = mapsTo(bookingById(id)); if (url) window.open(url, '_blank', 'noopener'); send('go' + id, `/pk/${id}/start`).then(r => { if (r) share(); }); break; }
    case 'maps': { const url = mapsTo(bookingById(id)); if (url) window.open(url, '_blank', 'noopener'); else toast('This booking has no location or address.'); break; }
    case 'code': {
      const c = String(CODE[id] || '').replace(/\D/g, '');
      if (c.length !== 4) { toast('Type the 4-digit code the customer tells you.'); break; }
      // picked up: the code box goes away, so it lets go of the keys first (a box in use is never drawn again)
      const at = FIX && Date.now() - FIX.t < 60000 ? { lat: FIX.lat, lng: FIX.lng, acc: FIX.acc } : {};
      send('code' + id, `/pk/${id}/picked`, { code: c, ...at }).then(r => { if (r) { delete CODE[id]; const f = document.activeElement; if (f && f.closest && f.closest('.pkf')) f.blur(); share(); R(); } });
      break;
    }
    case 'map': MAPBK = id; MAPSRC = ''; drawMap(); if (!pkOf(id)) pkLoad(); break;
    case 'mapx': MAPBK = 0; drawMap(); break;
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset && t.dataset.pki === 'code') { const v = t.value.replace(/\D/g, '').slice(0, 4); if (t.value !== v) t.value = v; CODE[Math.floor(+t.dataset.id)] = v; }
});
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === 'Escape') { if (MAPBK) { MAPBK = 0; drawMap(); } else if (QUEUE.length && document.getElementById('pkpop')) { QUEUE.shift(); drawPop(); } }
  if (e.key === 'Enter' && t.dataset && t.dataset.pki === 'code') { e.preventDefault(); document.querySelector(`[data-pk="code"][data-id="${Math.floor(+t.dataset.id)}"]`)?.click(); }
});
// opened straight at the Pickups page (a reload)
if (B.ui.authed && B.pkOn()) pkLoad();
})();
