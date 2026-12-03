/* Shared by the shop screen and the staff link. */
'use strict';
// Sam 30 Nov: the attendance opens on panel.bikesurgeon.online/attendance. The old address goes there once the server update
// has checked the new one (the update then writes moved.json next to this app).
if (/^billing\./.test(location.hostname)) fetch('/attendance/moved.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null))
  .then(m => { if (m && /^https:\/\/[a-z0-9.-]+$/.test(m.to || '')) location.replace(m.to + location.pathname + location.search + location.hash); })
  .catch(() => {});
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = { me: null, tab: 'home', pos: null, watch: null, histMonth: null, busy: false, blink: true, office: null };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
function deviceId() {
  let d = store.get('bs_dev', '');
  if (!d) { d = 'd' + Date.now().toString(36) + '-' + Array.from(crypto.getRandomValues(new Uint8Array(10)), b => b.toString(16).padStart(2, '0')).join(''); store.set('bs_dev', d); }
  return d;
}
function deviceName() {
  const ua = navigator.userAgent; const m = ua.match(/\(([^)]+)\)/); return (m ? m[1] : ua).slice(0, 120);
}

function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = err ? 'err' : ''; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, err ? 5000 : 3500);
}
function modal(html) {
  const m = $('#modal'); m.innerHTML = '<div class="box">' + html + '</div>'; m.hidden = false;
  m.onclick = e => { if (e.target === m) closeModal(); };
}
function closeModal() { $('#modal').hidden = true; $('#modal').innerHTML = ''; }

/* ---------- time + labels ---------- */
const t12 = t => { if (!t) return '—'; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + String(m).padStart(2, '0') + ' ' + ap; };
const addMin = (t, n) => { let [h, m] = t.split(':').map(Number); m += n; h += Math.floor(m / 60); m = ((m % 60) + 60) % 60; return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };
const dLabel = d => new Date(d + 'T12:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
const mLabel = m => new Date(m + '-01T12:00:00').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const pad = n => String(n).padStart(2, '0');
function localStamp(d = new Date()) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
const STATUS_CHIP = { present: 'g', late: 'o', half_day: 'o', absent: 'r', leave: 'b', week_off: '', week_off_worked: 'g', week_off_half: 'o' };

/* ---------- GPS ---------- */
function distM(a, b, c, d) { const R = 6371000, t = x => x * Math.PI / 180; const x = Math.sin(t(c - a) / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(t(d - b) / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(x))); }
function startGps() {
  if (!navigator.geolocation || S.watch !== null) return;
  S.watch = navigator.geolocation.watchPosition(p => { S.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() }; placeChip(); },
    e => { S.posErr = e.code === 1 ? 'Location is off. Allow location for this site.' : 'Location not found'; placeChip(); },
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 });
}
function getPos(maxAge = 30000) {
  return new Promise(res => {
    if (S.pos && Date.now() - S.pos.at < maxAge) return res(S.pos);
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(p => { S.pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() }; res(S.pos); },
      () => res(S.pos || null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 20000 });
  });
}
function placeChip() {
  const el = $('#place'); if (!el) return;
  if (!S.pos) { el.className = 'chip' + (S.posErr ? ' r' : ''); el.textContent = S.posErr || 'Finding location…'; return; }
  if (!S.office) return; const o = S.office, d = distM(S.pos.lat, S.pos.lon, o.lat, o.lon);
  if (S.pos.acc > 100) { el.className = 'chip o'; el.textContent = 'Weak GPS · ±' + S.pos.acc + ' m'; }
  else if (d <= o.radius) { el.className = 'chip g'; el.textContent = 'At shop · ' + d + ' m'; }
  else { el.className = 'chip o'; el.textContent = (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : d + ' m') + ' from shop'; }
}

/* ---------- face ---------- */
// Sam 30 Nov 19:15 IST: the shop tablet sat on "Loading face check" with nothing more. Now no step of the face check waits
// without an end: each step has a time limit and the screen shows the step and its seconds. face-api gets a picture of the
// camera (a canvas), never the video itself: with the video it waited for ever for a "load" event that a camera video never
// sends.
// Sam 1 Dec: still slow on the tablet (a mark took minutes) and no green box round the face. The face check now runs on
// the processor's fast way first (WebAssembly: its two files are in the app and on the server; the same exact numbers on
// every tablet, and quick), then the graphics (WebGL), and the old slow processor way (cpu) only last. The camera screen
// draws a green box round the face as soon as it sees one.
const FACE = { step: '', since: 0, how: '' };
const FACE_CPU = 'bs_face_cpu';   // this tablet's graphics got stuck before: they are skipped for 7 days
const FACE_WAY = { wasm: 'fast', webgl: 'graphics', cpu: 'slow' };
function within(p, ms, msg) {
  return new Promise((res, rej) => {
    const t = setTimeout(() => { const e = new Error(msg); e.slow = true; rej(e); }, ms);
    Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); });
  });
}
// Sam 1 Dec 12:27 IST: "the camera gets stuck, nothing shows, blinking does nothing". The face tool's fast way
// (WebAssembly) and its slow way (processor) answer without ever giving the page a moment, so a face check loop with no
// wait froze the whole screen (no box, no words, no Cancel, no timers) as soon as a face was in front of the camera.
// Tested in Chrome: 120 checks in 2.5 s and not one picture drawn; with this wait, 117 checks and 118 pictures drawn.
// Every round of the camera screen waits for one picture of the screen first.
const yieldUI = () => new Promise(r => {
  let done = false;
  const go = () => { if (!done) { done = true; r(); } };
  requestAnimationFrame(() => setTimeout(go, 0));
  setTimeout(go, 60);   // a page in the background draws nothing
});
let modelsReady = null;
function loadModels() {
  if (modelsReady) return modelsReady;
  FACE.since = Date.now(); FACE.how = '';
  modelsReady = (async () => {
    FACE.step = 'Getting the face tool';
    for (let i = 0; i < 100 && typeof faceapi === 'undefined'; i++) await new Promise(r => setTimeout(r, 100));
    if (typeof faceapi === 'undefined') throw new Error('Face tool did not load. Check internet once and open again.');
    const tf = faceapi.tf, nets = [faceapi.nets.tinyFaceDetector, faceapi.nets.faceLandmark68Net, faceapi.nets.faceRecognitionNet];
    const NOSTART = 'The face check could not start on this tablet. Tap Try again.';
    const use = async name => { try { return await within(tf.setBackend(name), 20000, 'slow') && tf.getBackend() === name; } catch (e) { return false; } };
    // the files again for each way (made for it; nothing read back from a way that stopped answering)
    const load = () => within(Promise.all(nets.map(n => n.loadFromUri('models'))), 90000, 'The face files did not load. Check the internet and tap Try again.');
    // a tablet's first face check is slow (each way gets ready): done here once, before anyone taps
    const warm = async () => {
      const c = document.createElement('canvas'); c.width = 640; c.height = 480; c.getContext('2d').fillRect(0, 0, 640, 480);
      await faceapi.detectSingleFace(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 224 })); await yieldUI();
      await faceapi.detectFaceLandmarks(c); await yieldUI();
      await faceapi.computeFaceDescriptor(c);
    };
    // the fast way's files (wasm/, next to this page), one thread (a tablet page cannot share memory between threads)
    try { tf.setWasmPaths('wasm/'); } catch (e) { /* set before, or this face tool has no fast way */ }
    try { tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false); } catch (e) { /* no such setting */ }
    const graphicsStuck = Date.now() - store.get(FACE_CPU, 0) < 7 * 864e5;
    const ways = graphicsStuck ? ['wasm', 'cpu'] : ['wasm', 'webgl', 'cpu'];
    let failed = null;
    for (const way of ways) {
      const tail = way === 'wasm' ? '' : ' (' + FACE_WAY[way] + ' way)';
      FACE.step = 'Starting the face check' + tail;
      if (!(await use(way))) { console.warn('face check: the ' + FACE_WAY[way] + ' way could not start here'); continue; }
      FACE.how = way;
      try {
        FACE.step = 'Loading the face files' + tail;
        await load();
        FACE.step = 'Getting the face check ready' + tail;
        await within(warm(), way === 'cpu' ? 120000 : 30000, 'no answer in time');
        FACE.step = 'Ready';
        console.log('face check ready (' + way + ') in ' + Math.round((Date.now() - FACE.since) / 1000) + ' s');
        return;
      } catch (e) {
        failed = e;
        if (way === 'webgl') { store.set(FACE_CPU, Date.now()); console.warn('face check: the graphics did not answer (' + e.message + '), the processor is used now'); }
        else console.warn('face check: the ' + FACE_WAY[way] + ' way did not answer (' + e.message + ')');
      }
    }
    FACE.how = '';
    throw new Error(failed && /face files did not load/.test(failed.message) ? failed.message : NOSTART);
  })();
  modelsReady.catch(e => { console.warn('face check: ' + e.message); modelsReady = null; });
  return modelsReady;
}
// how far the face is turned (the nose against the middle of the face box): 0 = straight at the camera
function turnOf(f) { const b = f.detection.box, n = f.landmarks.getNose()[3]; return Math.abs((n.x - (b.x + b.width / 2)) / b.width); }
// the average of the pictures' faces (sent too, for a server of before 3 Dec that reads one face only)
function avgFace(list) { const a = new Array(128).fill(0); list.forEach(f => { for (let i = 0; i < 128; i++) a[i] += f.descriptor[i] / list.length; }); return a; }
function ear(eye) { const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); return (d(eye[1], eye[5]) + d(eye[2], eye[4])) / (2 * d(eye[0], eye[3])); }

/**
 * Opens the front camera. mode 'mark' = {descriptor, blink, photo} of the face as soon as it is there (a blink first only
 * when the owner turned the blink check on); with send(face), the camera stays on while the server checks it and a face
 * the server did not match is tried again with a new picture (3 tries), and the server's answer is returned.
 * mode 'register' = returns 3 poses [{descriptor, photo}].
 */
function faceCapture(mode, title, send) {
  return new Promise((resolve, reject) => {
    const wrap = document.createElement('div');
    wrap.className = 'cam';
    const poses = ['Look straight', 'Turn a little to one side', 'Now a little to the other side'];
    let side = 0;
    wrap.innerHTML = '<video playsinline muted autoplay></video><canvas class="ov"></canvas><div class="ring"></div><div class="top"><b>' + esc(title) + ' <small class="way"></small></b><button type="button">Cancel</button></div>' +
      '<div class="bottom"><div class="msg">Starting camera…</div><div class="hint muted"></div><div class="steps"></div></div>';
    document.body.appendChild(wrap);
    const video = $('video', wrap), msg = $('.msg', wrap), hint = $('.hint', wrap), ring = $('.ring', wrap), steps = $('.steps', wrap), ov = $('canvas.ov', wrap);
    let stream = null, stop = false, tick = 0;
    const halt = () => { stop = true; clearInterval(tick); if (stream) stream.getTracks().forEach(t => t.stop()); };
    const end = (err, val) => { halt(); wrap.remove(); err ? reject(err) : resolve(val); };
    $('.top button', wrap).onclick = () => end(new Error('cancel'));
    // a step that cannot go on shows why, with "Try again" (a fresh start of the screen: graphics that stopped answering
    // only come back that way)
    const fail = e => {
      if (stop) return;
      halt(); ring.className = 'ring'; msg.textContent = e.message; hint.textContent = '';
      steps.innerHTML = '<button type="button" class="btn small">Try again</button>';
      $('button', steps).onclick = () => location.reload();
    };
    // a face check that gives no answer in time: on the graphics way, after "Try again" they are skipped (7 days)
    const stuck = () => {
      if (FACE.how === 'webgl') store.set(FACE_CPU, Date.now());
      fail(new Error('The face check got stuck. Tap Try again.'));
    };
    // the picture face-api gets: this canvas with the camera's latest frame (never the video, see above)
    const frame = document.createElement('canvas');
    let fctx = null;
    const grab = () => {
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h || video.readyState < 2) return null;
      if (frame.width !== w || frame.height !== h) { frame.width = w; frame.height = h; }
      if (!fctx) fctx = frame.getContext('2d', { willReadFrequently: true });
      fctx.drawImage(video, 0, 0, w, h);
      return frame;
    };
    // the box round the face on the camera picture (Sam 1 Dec): green as soon as a face is seen, yellow while it is too far
    // away, none without a face. The canvas has the camera picture's size and is shown like the video (same crop, mirrored).
    const GREEN = '#3ddc84', YELLOW = '#F9C21A';
    let octx = null;
    const faceBox = (box, color) => {
      const w = frame.width, h = frame.height;
      if (!w || !h) return;
      if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; }
      if (!octx) octx = ov.getContext('2d');
      octx.clearRect(0, 0, w, h);
      ring.style.opacity = box ? '0' : '';   // the circle is the guide until the box is there
      if (!box) return;
      octx.lineWidth = Math.max(3, Math.round(w / 140)); octx.strokeStyle = color;
      octx.beginPath();
      if (octx.roundRect) octx.roundRect(box.x, box.y, box.width, box.height, Math.min(box.width, box.height) * 0.12);
      else octx.rect(box.x, box.y, box.width, box.height);
      octx.stroke();
    };
    const snap = () => { const c = document.createElement('canvas'); const w = 480, h = Math.round(w * frame.height / frame.width) || 640; c.width = w; c.height = h; c.getContext('2d').drawImage(frame, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.72); };
    const setSteps = (done, list) => { steps.innerHTML = list.map((p, i) => '<span class="' + (i < done ? 'done' : '') + '">' + esc(p) + '</span>').join(''); };
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // one face check with a time limit: the result, null (no face) or 'stuck'
    const check = async (task, ms) => { try { return await within(task, ms, 'stuck'); } catch (e) { return e.slow ? 'stuck' : null; } };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      } catch (e) { return end(new Error('Camera blocked. Allow camera for this site in phone settings.')); }
      if (stop) { stream.getTracks().forEach(t => t.stop()); return; }
      video.srcObject = stream; video.muted = true;
      video.play().catch(() => {});
      msg.textContent = 'Loading face check…';
      const show = () => { hint.textContent = FACE.step + ' · ' + Math.round((Date.now() - FACE.since) / 1000) + ' s'; };
      show(); tick = setInterval(show, 1000);
      try { await loadModels(); } catch (e) { return fail(e); }
      clearInterval(tick); hint.textContent = '';
      $('.way', wrap).textContent = FACE_WAY[FACE.how] || '';
      if (stop) return;
      msg.textContent = 'Starting camera…';
      for (let i = 0; i < 160 && !stop && !grab(); i++) await wait(50);
      if (stop) return;
      if (!grab()) return fail(new Error('The camera picture did not start. Tap Try again.'));
      msg.textContent = 'Bring your face inside the circle';
      const slow = FACE.how === 'cpu';
      // one size for every check (Sam 1 Dec): a face close to the camera that the quick look found was sometimes missed by a
      // bigger look of the same picture, and the screen stayed on "Checking…"
      const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });
      if (mode === 'mark') {
        // Sam 1 Dec ("it marked at once in the old black app"; its code: no blink, the face found, one picture checked and
        // sent): the face in two pictures in a row (same place: standing still, close enough), then one full check of the
        // last one, sent at once. A blink first only when the owner turns the blink check on (Admin > Settings): then the
        // quick check also reads the eyes, many times a second.
        const quick = opts;
        let openEar = 0, closed = false, blink = !S.blink, t0 = Date.now(), prev = null, tries = 0;
        const cancelBtn = $('.top button', wrap);
        while (!stop) {
          await yieldUI();   // the screen shows the last answer first (see yieldUI)
          if (stop) break;
          const pic = grab();
          if (!pic) { await wait(100); continue; }   // the picture paused: wait
          const eyes = !blink;
          const det = await check(eyes ? faceapi.detectSingleFace(pic, quick).withFaceLandmarks() : faceapi.detectSingleFace(pic, quick), slow ? 30000 : 15000);
          if (stop) break;
          if (det === 'stuck') return stuck();
          if (!det) { prev = null; faceBox(null); ring.className = 'ring'; msg.textContent = 'Bring your face inside the circle'; hint.textContent = 'Good light, no helmet or mask'; await wait(60); continue; }
          const box = eyes ? det.detection.box : det.box;
          if (box.width < pic.width * 0.22) { prev = null; faceBox(box, YELLOW); ring.className = 'ring ok'; msg.textContent = 'Come a little closer'; hint.textContent = ''; continue; }
          faceBox(box, GREEN);
          if (eyes) {
            const e = (ear(det.landmarks.getLeftEye()) + ear(det.landmarks.getRightEye())) / 2;
            if (!closed && e > openEar * 0.9) openEar = openEar ? openEar * 0.8 + e * 0.2 : e;
            if (openEar && e < openEar * 0.75) closed = true;
            if (closed && e > openEar * 0.88) { blink = true; closed = false; }
            ring.className = 'ring ok'; msg.textContent = 'Now blink your eyes once';
            hint.textContent = Date.now() - t0 > (slow ? 4000 : 7000) ? 'Close your eyes fully for a moment, then open' : 'This shows it is really you, not a photo';
            prev = box;
            continue;
          }
          const still = prev && Math.abs(box.x + box.width / 2 - (prev.x + prev.width / 2)) < box.width * 0.15 && Math.abs(box.width - prev.width) < box.width * 0.15;
          prev = box;
          if (!still) { ring.className = 'ring ok'; msg.textContent = 'Hold still…'; hint.textContent = ''; continue; }
          ring.className = 'ring good'; msg.textContent = 'Checking…'; hint.textContent = '';
          await yieldUI();
          if (stop) break;
          // the full check on this same picture
          const full = await check(faceapi.detectSingleFace(pic, opts).withFaceLandmarks().withFaceDescriptor(), slow ? 60000 : 20000);
          if (stop) break;
          if (full === 'stuck') return stuck();
          if (!full) { prev = null; continue; }
          const b = full.detection.box;
          // the face for the match must be the one seen (and the one that blinked): same place, same size
          if (Math.abs(b.x + b.width / 2 - (box.x + box.width / 2)) > box.width * 0.3 || Math.abs(b.width - box.width) > box.width * 0.35) { prev = null; blink = !S.blink; closed = false; t0 = Date.now(); continue; }
          // Sam 3 Dec ("another person's face was marked as mine"): the face looks straight at the camera, and 3 pictures in a row
          // of the same face are checked (1 on the slow way); the server matches their average (less camera noise) against
          // every staff, not only the one tapped
          if (turnOf(full) > 0.12) { prev = null; ring.className = 'ring ok'; msg.textContent = 'Look straight at the camera'; continue; }
          const shots = [full], need = slow ? 1 : 3;
          while (shots.length < need && !stop) {
            await yieldUI();
            if (stop) break;
            const p2 = grab();
            if (!p2) break;
            const f2 = await check(faceapi.detectSingleFace(p2, opts).withFaceLandmarks().withFaceDescriptor(), 20000);
            if (stop) break;
            if (f2 === 'stuck') return stuck();
            if (!f2) break;
            const b2 = f2.detection.box;
            if (Math.abs(b2.x + b2.width / 2 - (b.x + b.width / 2)) > b.width * 0.3 || Math.abs(b2.width - b.width) > b.width * 0.35 || turnOf(f2) > 0.12) break;
            shots.push(f2);
          }
          if (stop) break;
          if (shots.length < need) { prev = null; ring.className = 'ring ok'; msg.textContent = 'Hold still…'; continue; }
          const face = { descriptor: avgFace(shots), descriptors: shots.map(x => Array.from(x.descriptor)), blink: S.blink ? 1 : 0, photo: snap() };
          if (!send) { msg.textContent = 'Done ✓'; return end(null, face); }
          // the server checks it while the camera stays on
          msg.textContent = 'Saving…'; cancelBtn.disabled = true;
          try {
            const r = await send(face);
            msg.textContent = 'Done ✓';
            return end(null, r);
          } catch (e) {
            cancelBtn.disabled = false;
            if (stop) return;
            const d = e.data || {};
            // the face did not match: again with a new picture (the server keeps each try with its photo)
            if (d.retry && ++tries < 3) { prev = null; faceBox(null); msg.textContent = 'Once more: look straight at the camera'; hint.textContent = ''; await wait(400); continue; }
            // the owner turned the blink check on just now: the blink, then the same again
            if (d.blink && !S.blink) { S.blink = true; blink = false; prev = null; t0 = Date.now(); continue; }
            return end(e);
          }
        }
        return;
      }
      let got = [], lastPoseAt = 0;
      setSteps(0, poses);
      while (!stop) {
        await yieldUI();   // the screen shows the last answer first (see yieldUI)
        if (stop) break;
        const pic = grab();
        if (!pic) { await wait(100); continue; }
        const det = await check(faceapi.detectSingleFace(pic, opts).withFaceLandmarks().withFaceDescriptor(), slow ? 60000 : 20000);
        if (stop) break;
        if (det === 'stuck') return stuck();
        if (!det) { faceBox(null); ring.className = 'ring'; msg.textContent = 'Bring your face inside the circle'; hint.textContent = 'Good light, no helmet or mask'; await wait(120); continue; }
        const box = det.detection.box, vw = pic.width;
        if (box.width < vw * 0.22) { faceBox(box, YELLOW); ring.className = 'ring ok'; msg.textContent = 'Come a little closer'; continue; }
        faceBox(box, GREEN);
        {
          const i = got.length;
          ring.className = 'ring ok';
          msg.textContent = poses[i]; hint.textContent = 'Hold still…';
          const nose = det.landmarks.getNose()[3], mid = box.x + box.width / 2, turn = (nose.x - mid) / box.width; // mirrored video: + = their left
          const poseOk = i === 0 ? Math.abs(turn) < 0.06 : i === 1 ? Math.abs(turn) > 0.07 : turn * side < 0 && Math.abs(turn) > 0.07;
          if (poseOk && i === 1) side = Math.sign(turn);
          if (poseOk && det.detection.score > 0.6 && Date.now() - lastPoseAt > 900) {
            got.push({ descriptor: Array.from(det.descriptor), photo: snap() }); lastPoseAt = Date.now();
            ring.className = 'ring good'; setSteps(got.length, poses);
            if (got.length === 3) { msg.textContent = 'Saving…'; return end(null, got); }
            if (navigator.vibrate) navigator.vibrate(60);
          }
        }
      }
    })();
  });
}
