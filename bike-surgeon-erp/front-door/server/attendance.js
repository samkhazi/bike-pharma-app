// The attendance app on panel.bikesurgeon.online/attendance (Sam 30 Nov: "swipe that into panel domain"). The app itself
// (PHP: the shop screen, the staff page, the attendance admin) stays where it was installed on this server (the billing
// site's attendance folder, the same database); the front door passes every /attendance request to it and its answer
// back. No ERP sign-in here: the shop screen, the staff page and the attendance admin have their own logins.
// The app learns the visitor's real address from the front door (x-bs-client-ip), trusted only with the key that the
// server update made for the two of them (ATT_PROXY_KEY here, proxy_key in the app's private folder).
'use strict';
const http = require('node:http');
const https = require('node:https');

const env = k => String(process.env[k] || '').trim();
const SITE = () => env('ATT_SITE') || 'billing.bikesurgeon.online';   // the site that runs the app on this server
const UP = () => new URL(env('ATT_UP') || 'https://127.0.0.1:443');      // where that site answers on this server
const on = () => env('ATT_PROXY_KEY').length >= 32;
// the hop to the app never leaves this server, so its certificate is not checked (a renewal can never stop the attendance)
// a free connection is closed by us after 4 s, before the web server closes it (else a request sent on it at that moment
// fails with "read ECONNRESET" and the shop screen shows an error or misses a photo)
const agents = { 'http:': new http.Agent({ keepAlive: true, maxSockets: 32, timeout: 4000 }),
  'https:': new https.Agent({ keepAlive: true, maxSockets: 32, timeout: 4000, rejectUnauthorized: false }) };
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'host',
  'proxy-authorization', 'proxy-authenticate', 'cookie', 'x-real-ip', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto',
  'cf-connecting-ip', 'forwarded']);
const SELF = 'bs_gate';   // the front door's own cookie never goes to the app
// the app's code and pages: always asked again (an update reaches the shop screen at once); face models and photos are kept
const CODE_RE = /(?:\/|\.(?:html|js|css|json))$/i;
// the Android app (attendance/app): Chrome opens it full screen only when this site names the app and the key it is signed
// with (the test key in attendance/app/app/debug.keystore). update.sh puts the same file in the site folder for the web server.
const APP = { package: 'com.bikesurgeon.attendance', sha256: ['08:85:6E:6E:40:11:C4:CB:5C:96:3C:6E:12:30:B7:4F:C0:2E:71:00:0A:09:72:54:46:34:35:F5:80:5D:34:2F'] };
const ASSETLINKS = JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'],
  target: { namespace: 'android_app', package_name: APP.package, sha256_cert_fingerprints: APP.sha256 } }]) + '\n';
function assetlinks(req, res) {
  res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'public, max-age=3600', 'content-length': Buffer.byteLength(ASSETLINKS) });
  res.end(req.method === 'HEAD' ? undefined : ASSETLINKS);
}

// the visitor: this server's web server (nginx) puts the real address in x-real-ip; anything else is the socket itself
function clientIp(req) {
  const a = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (a !== '127.0.0.1' && a !== '::1') return a;
  const real = String(req.headers['x-real-ip'] || '').trim();
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return real || xff[xff.length - 1] || a;
}

// only the app's own folder: '/attendance/..', encoded slashes and the like never reach the rest of the billing site
function cleanPath(u) {
  let p;
  try { p = decodeURIComponent(u.pathname); } catch { return null; }
  if (!p.startsWith('/attendance/') || /[\\%\0]/.test(p) || /(^|\/)\.\.?(\/|$)/.test(p.slice(1))) return null;
  return u.pathname + u.search;
}

// the attendance admin (its page and its API): the person signed in here goes with it (Sam 8 Dec 9:37 PM IST: the owners and
// the managers open the attendance from the panel's menu, no second sign in); the app trusts it only with the shared key
const GATED = /^\/attendance\/(?:admin(?:\/.*)?|api\/admin\.php)$/;
const gated = u => GATED.test(u.pathname);

function handle(req, res, u, fail, who = null) {
  if (u.pathname === '/attendance') { res.writeHead(301, { location: '/attendance/' + u.search, 'cache-control': 'no-store' }); return res.end(); }
  const e = (status, msg) => fail(req, res, Object.assign(new Error(msg), { status }));
  if (!on()) return e(404, 'The attendance is not on this link yet.');
  if (!['GET', 'HEAD', 'POST', 'OPTIONS'].includes(req.method)) return e(405, 'Not allowed.');
  const path = cleanPath(u);
  if (!path) return e(404, 'Not found.');
  const up = UP(), tls = up.protocol === 'https:';
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k) && !k.startsWith('x-bs-')) headers[k] = v;
  const ck = String(req.headers.cookie || '').split(/;\s*/).filter(c => c && !c.startsWith(SELF + '=')).join('; ');
  if (ck) headers.cookie = ck;
  headers.host = SITE();
  headers['x-bs-proxy'] = env('ATT_PROXY_KEY');
  headers['x-bs-client-ip'] = clientIp(req);
  if (who && gated(u)) headers['x-bs-gate-user'] = Buffer.from(JSON.stringify(who), 'utf8').toString('base64');
  headers['x-forwarded-host'] = String(req.headers.host || '');
  headers['x-forwarded-proto'] = 'https';
  const opt = { host: up.hostname, port: up.port || (tls ? 443 : 80), method: req.method, path, headers, agent: agents[up.protocol], timeout: 120000 };
  if (tls) opt.servername = SITE();
  const r = (tls ? https : http).request(opt, ur => {
    const out = {};
    for (const [k, v] of Object.entries(ur.headers)) if (!HOP.has(k)) out[k] = v;
    delete out['access-control-allow-origin'];
    // a redirect of the app to its own site stays on this link
    if (out.location) out.location = String(out.location).replace(/^https?:\/\/([^/]+)(?=\/)/i, (m, h) => (h.toLowerCase() === SITE() || /^127\.0\.0\.1(:\d+)?$/.test(h) ? '' : m));
    if (CODE_RE.test(u.pathname)) { out['cache-control'] = 'no-cache'; delete out.expires; }
    if (!out['x-content-type-options']) out['x-content-type-options'] = 'nosniff';
    if (!out['x-frame-options'] || gated(u)) out['x-frame-options'] = 'SAMEORIGIN';   // the admin opens inside the panel's screen
    if (!out['referrer-policy']) out['referrer-policy'] = 'same-origin';
    res.writeHead(ur.statusCode, out);
    ur.pipe(res);
    ur.on('error', () => res.destroy());
  });
  r.on('timeout', () => r.destroy(new Error('timeout')));
  r.on('error', () => { if (res.headersSent) return res.destroy(); e(503, 'The attendance is not answering right now. Try again in a minute.'); });
  req.on('aborted', () => r.destroy());
  req.pipe(r);
}

module.exports = { handle, on, gated, clientIp, cleanPath, assetlinks, ASSETLINKS };
