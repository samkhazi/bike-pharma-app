'use strict';
// Bike Surgeon sync agent (Sam 16 Dec: counters keep working without internet). The same file runs on both servers:
//   SYNC_ROLE=shop    the shop server: the panels write here; every change of a panel's SQLite file goes to the online
//                     server at once (and again after an outage, in order, nothing lost); also answers the front door's
//                     "how far am I" (GET /seq) so a write made online through the shop is visible online before its answer.
//   SYNC_ROLE=online  the online server: a live mirror of the shop's files (POST /apply), its status for the owners (GET /status).
// SYNC_FILES = name=path;name=path (the same names on both servers). SYNC_KEY = the shared key (made by the pairing, never
// printed). SYNC_PEER = the online agent as the shop reaches it (through the shop's own tunnel), e.g. http://127.0.0.1:4101.
// The MySQL databases are not here: MySQL copies them both ways by itself (see ../README.md).
const http = require('node:http'), crypto = require('node:crypto'), fs = require('node:fs');
const S = require('./sqlsync');

const env = k => String(process.env[k] || '').trim();
const ROLE = env('SYNC_ROLE'), KEY = env('SYNC_KEY'), PEER = env('SYNC_PEER'), PORT = Number(env('SYNC_PORT') || 4100);
const FILES = Object.fromEntries(env('SYNC_FILES').split(';').filter(Boolean).map(x => x.split('=')).map(([n, p]) => [n.trim(), p.trim()]));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const dbs = {};
function db(name) {
  if (!dbs[name]) { if (!fs.existsSync(FILES[name])) return null; dbs[name] = S.open(FILES[name]); S.install(dbs[name]); owner(name); }
  return dbs[name];
}
// the agent runs as root: a -wal / -shm file it makes keeps the panel's owner (else the panel could not write its own file)
function owner(name) {
  try { const st = fs.statSync(FILES[name]);
    for (const x of ['-wal', '-shm']) { const f = FILES[name] + x; if (fs.existsSync(f) && fs.statSync(f).uid !== st.uid) fs.chownSync(f, st.uid, st.gid); } } catch { /* not root */ }
}
const state = { started: new Date().toISOString(), files: {}, peerOk: null, lastOk: null, lastErr: '' };
const F = n => (state.files[n] ||= { sent: 0, applied: 0, waiting: 0, at: null });

function body(req, max = 64 << 20) {
  return new Promise((ok, no) => { const c = []; let n = 0;
    req.on('data', d => { n += d.length; if (n > max) { no(new Error('too big')); req.destroy(); } else c.push(d); });
    req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); req.on('error', no); });
}
function send(res, code, obj) { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); }

// ---- shop: push every file's changes to the online mirror ------------------------------------------------------------------
async function pushOnce(name) {
  const d = db(name); if (!d) return 0;
  const from = Number(S.getState(d, 'sent_upto') || 0);
  const c = S.changes(d, from, 2000);
  F(name).waiting = S.top(d) - from;
  if (!c.items.length) { if (c.upto > from) S.setState(d, 'sent_upto', c.upto); return 0; }
  const r = await fetch(PEER + '/apply', { method: 'POST', headers: { 'content-type': 'application/json', 'x-sync-key': KEY },
    body: JSON.stringify({ file: name, upto: c.upto, items: c.items }), signal: AbortSignal.timeout(30000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || 'online mirror said ' + r.status);
  S.setState(d, 'sent_upto', c.upto); S.prune(d, c.upto);
  Object.assign(F(name), { sent: c.upto, at: new Date().toISOString(), waiting: S.top(d) - c.upto });
  return c.items.length;
}
let busy = false, wait = 300, beat = 0;
async function loop() {
  if (!busy) { busy = true;
    try { let n = 0; for (const name of Object.keys(FILES)) n += await pushOnce(name);
      if (!n && Date.now() - beat > 5000) {   // nothing to send: still ask now and then, so the status says if the link is there
        const r = await fetch(PEER + '/healthz', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('online mirror said ' + r.status); beat = Date.now(); }
      state.peerOk = true; state.lastOk = new Date().toISOString(); wait = n ? 50 : 300; }
    catch (e) { if (state.peerOk !== false || state.lastErr !== e.message) log('online mirror not reachable:', e.message);
      state.peerOk = false; state.lastErr = e.message; beat = 0; wait = Math.min(Math.max(wait * 2, 1000), 15000); }   // internet off: try again, slower
    busy = false; }
  setTimeout(loop, wait);
}

// ---- both: small HTTP answers (only on 127.0.0.1: the front door, and the shop through its tunnel) ----------------------
function server() {
  return http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/healthz') return send(res, 200, { ok: true, role: ROLE });
      if (!same(String(req.headers['x-sync-key'] || ''), KEY)) return send(res, 403, { error: 'key' });
      if (req.method === 'GET' && u.pathname === '/seq') {   // shop: the newest change of each file (front door header)
        const o = {}; for (const n of Object.keys(FILES)) { const d = db(n); o[n] = d ? S.top(d) : 0; } return send(res, 200, o);
      }
      if (req.method === 'GET' && u.pathname === '/status') {
        for (const n of Object.keys(FILES)) { const d = db(n); if (d && ROLE === 'online') F(n).applied = Number(S.getState(d, 'applied_upto') || 0); }
        return send(res, 200, { role: ROLE, ...state });
      }
      // online: changes made HERE on purpose (update.sh login words while the shop is live) go to the shop. update.sh calls
      // /mark before the words run and /pushback after: only the rows changed between the two go (sessions stay put).
      if (req.method === 'POST' && u.pathname === '/mark' && ROLE === 'online') {
        for (const n of Object.keys(FILES)) { const d = db(n); if (d) S.setState(d, 'pushback_upto', S.top(d)); }
        return send(res, 200, { ok: true });
      }
      if (req.method === 'POST' && u.pathname === '/pushback' && ROLE === 'online') {
        const skip = new Set(String(u.searchParams.get('skip') ?? 'sessions').split(',').filter(Boolean)); let n = 0;
        for (const name of Object.keys(FILES)) {
          const d = db(name); if (!d) continue;
          const from = Number(S.getState(d, 'pushback_upto') || 0), c = S.changes(d, from, 100000);
          const items = c.items.filter(i => !skip.has(i.tbl));
          if (items.length) {
            const r = await fetch((env('SHOP_SYNC_URL') || 'http://127.0.0.1:4102') + '/apply', { method: 'POST', signal: AbortSignal.timeout(30000),
              headers: { 'content-type': 'application/json', 'x-sync-key': KEY }, body: JSON.stringify({ file: name, upto: 0, items, back: true }) });
            const j = await r.json().catch(() => ({})); if (!r.ok || !j.ok) return send(res, 502, { error: name + ': ' + (j.error || 'the shop said ' + r.status) });
          }
          S.setState(d, 'pushback_upto', c.upto); n += items.length;
        }
        return send(res, 200, { ok: true, n });
      }
      if (req.method === 'POST' && u.pathname === '/apply' && ROLE === 'shop') {   // only the online server's pushback
        const j = JSON.parse(await body(req)); const d = db(j.file);
        if (!d || !j.back) return send(res, 404, { error: 'no' });
        return send(res, 200, { ok: true, ...S.apply(d, j.items) });
      }
      if (req.method === 'POST' && u.pathname === '/apply' && ROLE === 'online') {
        const j = JSON.parse(await body(req)); const d = db(j.file);
        if (!d) return send(res, 404, { error: 'no such file here: ' + j.file });
        const before = Number(S.getState(d, 'applied_upto') || 0);
        const r = j.upto > before ? S.apply(d, j.items) : { n: 0, skipped: 0 };   // sent twice (answer lost): once is enough
        if (j.upto > before) S.setState(d, 'applied_upto', j.upto);
        owner(j.file);
        Object.assign(F(j.file), { applied: Math.max(before, j.upto), at: new Date().toISOString() });
        state.lastOk = new Date().toISOString();
        return send(res, 200, { ok: true, ...r });
      }
      send(res, 404, { error: 'no' });
    } catch (e) { log('error', e.message); send(res, 500, { error: e.message }); }
  });
}

function start() {
  if (!/^(shop|online)$/.test(ROLE) || KEY.length < 32) { console.error('SYNC_ROLE (shop|online) and SYNC_KEY (32+) needed'); process.exit(1); }
  for (const n of Object.keys(FILES)) { const d = db(n); log(n, d ? 'ready' : 'file not found yet: ' + FILES[n]); }
  setInterval(() => { for (const n of Object.keys(FILES)) { try { if (dbs[n]) { dbs[n].close(); delete dbs[n]; } db(n); } catch (e) { log(n, e.message); } } }, 120000);   // new tables after an update
  server().listen(PORT, '127.0.0.1', () => log(`sync agent (${ROLE}) on 127.0.0.1:${PORT}`));
  // the shop: panel files up only when live (SYNC_PUSH=1); WhatsApp + SMS kept until the internet is there (a TEST copy keeps
  // them and never sends: OUTBOX_SEND=0)
  if (ROLE === 'shop') { if (env('SYNC_PUSH') !== '0') loop(); require('./outbox').start(); }
}
if (require.main === module) start();
module.exports = { start, _state: state };
