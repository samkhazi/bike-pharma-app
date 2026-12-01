// The bay cameras on the Bays page of the Service floor (Sam, 1 Dec 2026: "Sultan bhai ke portal mein saare bays dikhne hain
// jo chaalu hain, bay ke cameras bhi ... owner ke portal mein bhi"): the same way as the Admin panel's Live floor. A bay's camera
// link is the `bay` table's url of the billing (an HLS playlist on the camera server, http). The links stay on this server: the
// page plays /api/live/cam/<bay id>/index.m3u8, which this server fetches from the camera, because a browser does not play an
// http camera inside the https ERP.
//   GET /api/live/cam/:id/index.m3u8   the bay's playlist, its links turned into ours
//   GET /api/live/cam/:id/sub.m3u8?p=  a playlist inside it
//   GET /api/live/cam/:id/seg?p=       a piece of video, piped as it comes
//   GET /api/live/player/:id           the camera's own small page, shown in a frame on the Bays page
// Who: the owner and the service manager (Sultan); not the mechanic manager's or the pickup login.
'use strict';
const http = require('node:http');
const https = require('node:https');
const live = require('./billing');

const canCam = u => !!u && !u.mech && !u.pick && ['owner', 'service_manager'].includes(u.role);
const NO = 'Only the owner and the service manager see the bay cameras.';

function camLink(id) {
  const u = live.camUrl(id);
  if (!u) return null;
  try { return new URL(u); } catch { return null; }
}
// A file of a bay's camera: '' = its playlist; else a file next to it (a piece of video or a playlist inside it), only plain
// names in the playlist's own folder, so this server never asks any other address.
const CAM_FILE = /\.(m3u8|ts|m4s|mp4|aac|vtt)$/i;
function camTarget(id, p = '') {
  const base = camLink(id);
  if (!base) return null;
  if (!p) return { base, url: base };
  if (typeof p !== 'string' || p.length > 300 || !/^[A-Za-z0-9_\-./]+$/.test(p) || p.startsWith('/') || p.split('/').some(x => x === '' || x === '.' || x === '..') || !CAM_FILE.test(p)) return null;
  const dir = new URL('.', base), url = new URL(p, dir);
  return url.origin === base.origin && url.pathname.startsWith(dir.pathname) ? { base, url } : null;
}
// A playlist from the camera with each of its links turned into one of ours (relative, so it also works through the front
// door): a playlist inside it -> sub.m3u8?p=..., a piece of video -> seg?p=... A link to anywhere else stays as it is.
function camRewrite(text, from, base) {
  const dir = new URL('.', base);
  const ours = uri => {
    let t; try { t = new URL(String(uri).trim(), from); } catch { return null; }
    if (t.origin !== base.origin || !t.pathname.startsWith(dir.pathname)) return null;
    let rel; try { rel = decodeURIComponent(t.pathname.slice(dir.pathname.length)); } catch { return null; }
    if (!rel || !CAM_FILE.test(rel)) return null;
    return `${/\.m3u8$/i.test(rel) ? 'sub.m3u8' : 'seg'}?p=${encodeURIComponent(rel)}`;
  };
  return String(text).split(/\r?\n/).map(line => {
    if (!line.trim()) return line;
    if (line.startsWith('#')) return line.replace(/URI="([^"]*)"/g, (m, u) => { const r = ours(u); return r ? `URI="${r}"` : m; });
    return ours(line) || line;
  }).join('\n');
}
// GET one file of the camera (no redirects followed): resolves with the response, or fails with code ETIMEDOUT etc.
function camGet(url, ms = 8000) {
  return new Promise((ok, no) => {
    const r = (url.protocol === 'https:' ? https : http).get(url, { headers: { 'user-agent': 'bike-surgeon-erp', accept: '*/*' } }, ok);
    r.setTimeout(ms, () => r.destroy(Object.assign(new Error('The camera did not answer in time.'), { code: 'ETIMEDOUT' })));
    r.on('error', no);
  });
}
async function camText(url, ms, max = 2e6) {
  const r = await camGet(url, ms);
  if (r.statusCode !== 200) { r.resume(); return { code: r.statusCode, text: '' }; }
  r.setEncoding('utf8'); let text = '';
  for await (const c of r) { text += c; if (text.length > max) { r.destroy(); return { code: 413, text: '' }; } }
  return { code: 200, text };
}
const camWhy = e => (e.code === 'ETIMEDOUT' ? 'no answer in 8 seconds' : e.code === 'ECONNREFUSED' ? 'the camera server refused the connection'
  : e.code === 'EHOSTUNREACH' || e.code === 'ENETUNREACH' ? 'the camera server cannot be reached' : e.code === 'ENOTFOUND' ? 'the camera address is not known' : String(e.code || e.message || e).slice(0, 80));
const camCode = c => (c === 404 ? 'not streaming now (404)' : c === 413 ? 'the video list is too big' : `the camera answered ${c}`);
// {status, type, text} for a playlist, {status, res} (the camera's response, to pipe) for a piece of video
async function liveCam(id, file, p = '') {
  const t = camTarget(id, file === 'index' ? '' : p);
  if (!t || (file === 'sub' && !/\.m3u8$/i.test(p)) || (file === 'seg' && /\.m3u8$/i.test(p))) return { status: 404, error: t ? 'No such camera file.' : 'This bay has no camera link.' };
  try {
    if (file === 'seg') {
      const r = await camGet(t.url, 15000);
      if (r.statusCode !== 200) { r.resume(); return { status: r.statusCode === 404 ? 404 : 502, error: camCode(r.statusCode) }; }
      return { status: 200, res: r };
    }
    const { code, text } = await camText(t.url, 8000);
    if (code !== 200) return { status: code === 404 ? 404 : 502, error: camCode(code) };
    if (!text.startsWith('#EXTM3U')) return { status: 502, error: 'The camera did not send a video list.' };
    return { status: 200, type: 'application/vnd.apple.mpegurl', text: camRewrite(text, t.url, t.base) };
  } catch (e) { return { status: e.code === 'ETIMEDOUT' ? 504 : 502, error: `The camera: ${camWhy(e)}.` }; }
}

// The player page: its rules let the video play the way hls.js plays it (from a blob: address), which the floor's own pages do
// not allow. Its links are relative, so it works inside the one screen (/p/floor/api/live/player/<bay>) and on the panel's own
// address; hls.light.min.js is the Admin panel's copy (public/).
const PLAYER_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self'; img-src 'self' data:; frame-ancestors 'self'";
const PLAYER_JS = `'use strict';
(() => {
  const v = document.getElementById('v'), m = document.getElementById('m'), src = '../cam/' + document.body.dataset.bay + '/index.m3u8';
  const say = (t, again) => {
    m.hidden = !t; m.textContent = ''; if (!t) return;
    const s = document.createElement('span'); s.textContent = t; m.append(s);
    if (again) { const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Try again'; b.onclick = () => location.reload(); m.append(b); }
  };
  const fail = code => say(code === 404 ? 'This camera is not sending video now.' : code === 403 ? 'Your login cannot see the cameras.'
    : 'The camera is not answering. It may be switched off.', true);
  v.addEventListener('playing', () => say(''));
  v.addEventListener('waiting', () => { if (m.hidden) say('Loading…'); });
  if (window.Hls && Hls.isSupported()) {
    const h = new Hls({ enableWorker: false, liveDurationInfinity: true, manifestLoadingMaxRetry: 1, levelLoadingMaxRetry: 3, fragLoadingMaxRetry: 3 });
    let healed = false;
    h.on(Hls.Events.ERROR, (e, d) => {
      if (!d || !d.fatal) return;
      if (d.type === Hls.ErrorTypes.MEDIA_ERROR && !healed) { healed = true; h.recoverMediaError(); return; }
      h.destroy(); fail(d.response && d.response.code);
    });
    h.loadSource(src); h.attachMedia(v);
  } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
    v.src = src;
    v.addEventListener('error', () => fetch(src, { cache: 'no-store' }).then(r => fail(r.ok ? 0 : r.status), () => fail(0)), { once: true });
  } else say('This browser cannot play the camera. Open it in Chrome or Safari.');
  v.play().catch(() => {});
})();
`;

function routes(app, requireUser) {
  const cam = file => [requireUser, async (req, res) => {
    if (!canCam(req.user)) return res.status(403).json({ error: NO });
    let out;
    try { out = await liveCam(req.params.id, file, String(req.query.p || '')); } catch (e) { return res.status(502).json({ error: 'The bays could not be read: ' + String(e.message).slice(0, 120) }); }
    if (out.status !== 200) return res.status(out.status).json({ error: out.error });
    if (out.text != null) { res.setHeader('Content-Type', out.type); res.setHeader('Cache-Control', 'no-store'); return res.end(out.text); }
    const r = out.res, h = { 'Content-Type': r.headers['content-type'] || 'video/mp2t', 'Cache-Control': 'private, max-age=60' };
    if (r.headers['content-length']) h['Content-Length'] = r.headers['content-length'];
    res.writeHead(200, h);
    res.on('close', () => r.destroy());
    r.on('error', () => res.destroy());
    r.pipe(res);
  }];
  app.get('/api/live/cam/:id/index.m3u8', ...cam('index'));
  app.get('/api/live/cam/:id/sub.m3u8', ...cam('sub'));
  app.get('/api/live/cam/:id/seg', ...cam('seg'));
  app.get('/api/live/player.js', (req, res) => {
    res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.setHeader('Cache-Control', 'no-cache'); res.end(PLAYER_JS);
  });
  app.get('/api/live/player/:id', requireUser, (req, res) => {
    if (!canCam(req.user)) return res.status(403).json({ error: NO });
    const id = String(Math.max(0, parseInt(req.params.id, 10) || 0));
    res.setHeader('Content-Security-Policy', PLAYER_CSP); res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Bay camera</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
#m{position:absolute;left:12px;right:12px;bottom:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap;color:#eee;font:600 13px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
#m span{background:rgba(0,0,0,.65);padding:6px 10px;border-radius:8px}#m button{font:inherit;color:#111;background:#F8C018;border:0;border-radius:8px;padding:6px 12px;cursor:pointer}#m[hidden]{display:none}</style></head>
<body data-bay="${id}"><video id="v" muted autoplay playsinline controls></video><div id="m" role="status"><span>Connecting to the camera…</span></div>
<script src="../../../hls.light.min.js"></script><script src="../player.js"></script></body></html>`);
  });
}

module.exports = { routes, canCam, camTarget, camRewrite, liveCam };
