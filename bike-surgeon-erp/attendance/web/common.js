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
function getPos() {
  return new Promise(res => {
    if (S.pos && Date.now() - S.pos.at < 30000) return res(S.pos);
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
let modelsReady = null;
function loadModels() {
  if (modelsReady) return modelsReady;
  modelsReady = (async () => {
    for (let i = 0; i < 100 && typeof faceapi === 'undefined'; i++) await new Promise(r => setTimeout(r, 100));
    if (typeof faceapi === 'undefined') throw new Error('Face tool did not load. Check internet once and open again.');
    await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri('models'), faceapi.nets.faceLandmark68Net.loadFromUri('models'), faceapi.nets.faceRecognitionNet.loadFromUri('models')]);
    // a phone's first face check is slow (its graphics get ready): done here once, before anyone taps
    try {
      const c = document.createElement('canvas'); c.width = c.height = 224; c.getContext('2d').fillRect(0, 0, 224, 224);
      await faceapi.detectSingleFace(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 224 }));
      await faceapi.detectSingleFace(c, new faceapi.TinyFaceDetectorOptions({ inputSize: 320 }));
      await faceapi.detectFaceLandmarks(c);
      await faceapi.computeFaceDescriptor(c);
    } catch (e) { console.warn('face warm-up: ' + e.message); /* only the first check is slower */ }
  })();
  modelsReady.catch(() => { modelsReady = null; });
  return modelsReady;
}
function ear(eye) { const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); return (d(eye[1], eye[5]) + d(eye[2], eye[4])) / (2 * d(eye[0], eye[3])); }

/**
 * Opens the front camera. mode 'mark' = needs a blink, returns {descriptor, blink, photo}.
 * mode 'register' = returns 3 poses [{descriptor, photo}].
 */
function faceCapture(mode, title) {
  return new Promise((resolve, reject) => {
    const wrap = document.createElement('div');
    wrap.className = 'cam';
    const poses = ['Look straight', 'Turn a little to one side', 'Now a little to the other side'];
    let side = 0;
    wrap.innerHTML = '<video playsinline muted autoplay></video><div class="ring"></div><div class="top"><b>' + esc(title) + '</b><button type="button">Cancel</button></div>' +
      '<div class="bottom"><div class="msg">Starting camera…</div><div class="hint muted"></div><div class="steps"></div></div>';
    document.body.appendChild(wrap);
    const video = $('video', wrap), msg = $('.msg', wrap), hint = $('.hint', wrap), ring = $('.ring', wrap), steps = $('.steps', wrap);
    let stream = null, stop = false;
    const end = (err, val) => { stop = true; if (stream) stream.getTracks().forEach(t => t.stop()); wrap.remove(); err ? reject(err) : resolve(val); };
    $('.top button', wrap).onclick = () => end(new Error('cancel'));
    const snap = () => { const c = document.createElement('canvas'); const w = 480, h = Math.round(w * video.videoHeight / video.videoWidth) || 640; c.width = w; c.height = h; c.getContext('2d').drawImage(video, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.72); };
    const setSteps = (done, list) => { steps.innerHTML = list.map((p, i) => '<span class="' + (i < done ? 'done' : '') + '">' + esc(p) + '</span>').join(''); };
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
      } catch (e) { return end(new Error('Camera blocked. Allow camera for this site in phone settings.')); }
      video.srcObject = stream; video.muted = true;
      if (video.readyState < 1) await new Promise(r => video.onloadedmetadata = r);
      video.play().catch(() => {});
      msg.textContent = 'Loading face check…';
      try { await loadModels(); } catch (e) { return end(e); }
      // face-api waits for a "load" event that a video never sends while its picture has not started (it then waits for
      // ever: "Loading face check" stuck, Sam 30 Nov): the check starts only once the camera picture is there
      for (let i = 0; i < 160 && !stop && video.readyState < 3; i++) await new Promise(r => setTimeout(r, 50));
      if (stop) return;
      if (video.readyState < 3) return end(new Error('The camera picture did not start. Close the camera and try again.'));
      const opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 });
      if (mode === 'mark') {
        // the blink with the quick check (face and eyes only, many times a second, so no blink is missed), then one full
        // check of the same face for the match (Sam 30 Nov: the face check got stuck; the full check every time was slow)
        const quick = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });
        let openEar = 0, closed = false, blink = !S.blink, t0 = Date.now();
        while (!stop) {
          if (video.readyState < 3) { await new Promise(r => setTimeout(r, 100)); continue; }   // the picture paused: wait (never call face-api then)
          const det = await faceapi.detectSingleFace(video, quick).withFaceLandmarks().catch(() => null);
          if (stop) break;
          if (!det) { ring.className = 'ring'; msg.textContent = 'Bring your face inside the circle'; hint.textContent = 'Good light, no helmet or mask'; await new Promise(r => setTimeout(r, 80)); continue; }
          const box = det.detection.box;
          if (box.width < video.videoWidth * 0.22) { ring.className = 'ring ok'; msg.textContent = 'Come a little closer'; hint.textContent = ''; continue; }
          const e = (ear(det.landmarks.getLeftEye()) + ear(det.landmarks.getRightEye())) / 2;
          if (!closed && e > openEar * 0.9) openEar = openEar ? openEar * 0.8 + e * 0.2 : e;
          if (openEar && e < openEar * 0.75) closed = true;
          if (closed && e > openEar * 0.88) { blink = true; closed = false; }
          if (!blink) {
            ring.className = 'ring ok'; msg.textContent = 'Now blink your eyes once';
            hint.textContent = Date.now() - t0 > 7000 ? 'Close your eyes fully for a moment, then open' : 'This shows it is really you, not a photo';
            continue;
          }
          if (e < openEar * 0.85 || video.readyState < 3) continue;   // eyes still opening
          ring.className = 'ring good'; msg.textContent = 'Checking…'; hint.textContent = '';
          const full = await faceapi.detectSingleFace(video, opts).withFaceLandmarks().withFaceDescriptor().catch(() => null);
          if (stop) break;
          if (!full) continue;
          const b = full.detection.box;
          // the face for the match must be the one that blinked (same place, same size)
          if (Math.abs(b.x + b.width / 2 - (box.x + box.width / 2)) > box.width * 0.3 || Math.abs(b.width - box.width) > box.width * 0.35) { blink = !S.blink; closed = false; t0 = Date.now(); continue; }
          msg.textContent = 'Done ✓';
          return end(null, { descriptor: Array.from(full.descriptor), blink: 1, photo: snap() });
        }
        return;
      }
      let got = [], lastPoseAt = 0;
      setSteps(0, poses);
      while (!stop) {
        if (video.readyState < 3) { await new Promise(r => setTimeout(r, 100)); continue; }
        const det = await faceapi.detectSingleFace(video, opts).withFaceLandmarks().withFaceDescriptor().catch(() => null);
        if (stop) break;
        if (!det) { ring.className = 'ring'; msg.textContent = 'Bring your face inside the circle'; hint.textContent = 'Good light, no helmet or mask'; await new Promise(r => setTimeout(r, 120)); continue; }
        const box = det.detection.box, vw = video.videoWidth;
        if (box.width < vw * 0.22) { ring.className = 'ring ok'; msg.textContent = 'Come a little closer'; continue; }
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

