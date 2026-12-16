'use strict';
// Sam 16 Dec: the counters work without internet. The SHOP SERVER (a PC in the shop, on the LAN) runs this same front door
// with every panel; its panels' files are the real ones. This online front door is then a live mirror: it shows everything
// from its own copy (fast for the owners anywhere), and every change (anything but a read) is sent to the shop server
// through the shop's own tunnel, so bill numbers, stock and job cards are made in one place only. After the shop answers,
// the change is waited for here (at most a few seconds) so the next screen shows it.
//   SHOP_MODE=online   this server forwards changes; SHOP_URL = the shop's front door through the tunnel (http://127.0.0.1:4022),
//                      SYNC_URL = this server's sync agent, SHOP_SYNC_URL = the shop's agent through the tunnel, SYNC_KEY.
//   SHOP_MODE=shop     this is the shop server (nothing is forwarded; /__gate/link says if the internet link is there).
//   (empty)            as before Sam's ask: everything here.
const http = require('node:http');

const env = k => String(process.env[k] || '').trim();
const MODE = () => env('SHOP_MODE');
const READ = new Set(['GET', 'HEAD', 'OPTIONS']);
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);
// not the shop's: the attendance runs only online (its own database), the online health check
const LOCAL = p => p === '/healthz' || p === '/attendance' || p.startsWith('/attendance/') || p === '/__gate/link';

const wants = (req, u) => MODE() === 'online' && !READ.has(req.method) && !LOCAL(u.pathname);

async function agent(url, path, ms = 3000) {
  const r = await fetch(url + path, { headers: { 'x-sync-key': env('SYNC_KEY') }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(path + ' ' + r.status); return r.json();
}
// the shop's newest change of each file has reached this server's copy (or the time is up: the answer goes anyway)
async function caughtUp(maxMs = 4000) {
  try {
    const want = await agent(env('SHOP_SYNC_URL') || 'http://127.0.0.1:4102', '/seq', 2000);
    const t = Date.now();
    while (Date.now() - t < maxMs) {
      const st = await agent(env('SYNC_URL') || 'http://127.0.0.1:4100', '/status', 1500);
      if (Object.entries(want).every(([f, s]) => !st.files[f] || st.files[f].applied >= s)) return true;
      await new Promise(r => setTimeout(r, 80));
    }
  } catch { /* the answer is sent anyway */ }
  return false;
}

const OFF = 'The shop server cannot be reached right now (the shop internet or the shop PC is off). You can look at everything; ' +
  'changes are made at the shop. Try again in a minute.';
function forward(req, res, fail) {
  const to = new URL(env('SHOP_URL') || 'http://127.0.0.1:4022');
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k)) headers[k] = v;
  headers['x-forwarded-for'] = req.headers['x-forwarded-for'] || req.socket.remoteAddress || '';
  headers['x-bs-online'] = '1';
  const up = http.request({ host: to.hostname, port: to.port, path: req.url, method: req.method, headers, timeout: 60000 }, async r => {
    const out = {};
    for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k)) out[k] = v;
    if (r.statusCode < 400) await caughtUp();
    res.writeHead(r.statusCode, out);
    r.pipe(res);
  });
  let sent = false;
  up.on('timeout', () => up.destroy(new Error('slow')));
  up.on('error', () => { if (sent || res.headersSent) return res.destroy(); sent = true; fail(req, res, Object.assign(new Error(OFF), { status: 503 })); });
  req.pipe(up);
}

// the shop's internet: the online panel answers (asked at most every 10 s; the answer is kept)
let net = { at: 0, ok: false };
async function internet() {
  if (Date.now() - net.at < 10000) return net.ok;
  const ok = await fetch((env('ONLINE_URL') || 'https://panel.bikesurgeon.online') + '/healthz', { signal: AbortSignal.timeout(3000) }).then(r => r.ok, () => false);
  net = { at: Date.now(), ok }; return ok;
}
// /__gate/link for the screens and the desktop app (no sign-in): shop server or not, its internet / the shop link
async function link(res, json) {
  const m = MODE();
  if (!m) return json(res, 200, { mode: '' });
  if (m === 'shop') return json(res, 200, { mode: m, internet: await internet() });
  try { const st = await agent(env('SYNC_URL') || 'http://127.0.0.1:4100', '/status', 1500);
    const shop = await fetch((env('SHOP_URL') || 'http://127.0.0.1:4022') + '/healthz', { signal: AbortSignal.timeout(2500) }).then(r => r.ok, () => false);
    return json(res, 200, { mode: m, shop, since: st.lastOk });
  } catch { return json(res, 200, { mode: m, internet: false, shop: false }); }
}

module.exports = { wants, forward, link, caughtUp, _: { LOCAL } };
