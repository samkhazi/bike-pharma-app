/* Keeps the app, face models and face tool on the phone, so it opens fast and works with weak internet. API calls always go to the server.
   Only its own old copies are removed (the staff photos the shop screen keeps, bs-att-photos-*, stay). */
const C = 'bs-att-v11';
const FILES = ['./', 'index.html', 'app.css?v=5', 'common.js?v=10', 'kiosk.js?v=7', 'logo.svg', 'manifest.json', 'icon.svg', 'icon-192.png',
  'models/tiny_face_detector_model-weights_manifest.json', 'models/tiny_face_detector_model-shard1',
  'models/face_landmark_68_model-weights_manifest.json', 'models/face_landmark_68_model-shard1',
  'models/face_recognition_model-weights_manifest.json', 'models/face_recognition_model-shard1', 'models/face_recognition_model-shard2',
  'wasm/tfjs-backend-wasm-simd.wasm', 'wasm/tfjs-backend-wasm.wasm',
  'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12/dist/face-api.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bs-att-v') && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.pathname.includes('/api/') || u.pathname.includes('/admin') || u.pathname.includes('/me/') || u.pathname.endsWith('me.js')) return;
  const isPage = e.request.mode === 'navigate';
  e.respondWith(isPage
    ? fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put('index.html', cp)); return r; }).catch(() => caches.match('index.html'))
    : caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok && (u.pathname.includes('/models/') || u.pathname.includes('/wasm/') || u.host === 'cdn.jsdelivr.net')) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; })));
});
