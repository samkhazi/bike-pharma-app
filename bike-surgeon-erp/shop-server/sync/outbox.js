'use strict';
// WhatsApp + SMS at the shop server (Sam 16 Dec: the internet goes, the work goes on). On the shop the panels' SmartPing and
// Fast2SMS addresses point here (SMARTPING_API_URL=http://127.0.0.1:4110/wa, FAST2SMS_URL=http://127.0.0.1:4110/sms): every
// message is kept on disk at once and answered "queued" (the panel goes on), then sent in order as soon as the internet is
// there. A message with a picture or PDF waits until that file is online (the files go up by themselves), at most 2 hours.
const http = require('node:http'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const env = k => String(process.env[k] || '').trim();
const WA_REAL = () => env('OUTBOX_WA_URL') || 'https://backend.api-wa.co/campaign/smartping/api/v2';
const SMS_REAL = () => env('OUTBOX_SMS_URL') || 'https://www.fast2sms.com/dev/bulkV2';
let db;
function open(file = env('OUTBOX_DB') || '/var/lib/bs-shop/outbox.db') {
  db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS msg (id INTEGER PRIMARY KEY, kind TEXT NOT NULL, method TEXT NOT NULL, query TEXT NOT NULL DEFAULT '',
      headers TEXT NOT NULL DEFAULT '{}', body TEXT NOT NULL DEFAULT '', media TEXT, made TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0,
      sent TEXT, result TEXT)`);
  return db;
}
const body = req => new Promise((ok, no) => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); req.on('error', no); });

function server() {
  return http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/healthz') { res.end('ok'); return; }
      if (u.pathname === '/status') {
        const w = db.prepare('SELECT COUNT(*) n, MIN(made) oldest FROM msg WHERE sent IS NULL').get();
        const f = db.prepare("SELECT COUNT(*) n FROM msg WHERE sent IS NOT NULL AND result LIKE 'failed%' AND sent > ?").get(new Date(Date.now() - 86400000).toISOString());
        res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ waiting: w.n, oldest: w.oldest, failedToday: f.n })); return;
      }
      const kind = u.pathname === '/wa' ? 'wa' : u.pathname === '/sms' ? 'sms' : '';
      if (!kind) { res.statusCode = 404; res.end('{}'); return; }
      const b = await body(req);
      let media = null; try { const j = JSON.parse(b); media = j && j.media && j.media.url || null; } catch { /* SMS: no body */ }
      const h = {}; for (const k of ['content-type', 'user-agent']) if (req.headers[k]) h[k] = req.headers[k];
      db.prepare('INSERT INTO msg (kind, method, query, headers, body, media, made) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(kind, req.method, u.search, JSON.stringify(h), b, media, new Date().toISOString());
      res.setHeader('content-type', 'application/json');
      // what the panels read as "sent": SmartPing's success, Fast2SMS's return true
      res.end(JSON.stringify(kind === 'wa' ? { success: true, status: 'queued', message: 'Kept at the shop server; sent when the internet is there.' } : { return: true, message: ['queued at the shop server'] }));
    } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ success: false, error: e.message })); }
  });
}

async function online(url) {
  try { const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) }); return r.ok; } catch { return false; }
}
let busy = false;
async function tick() {
  if (busy || env('OUTBOX_SEND') === '0') return; busy = true;
  try {
    for (const m of db.prepare('SELECT * FROM msg WHERE sent IS NULL ORDER BY id LIMIT 30').all()) {
      if (m.media && !(await online(m.media))) {
        if (Date.now() - Date.parse(m.made) < 2 * 3600000) continue;             // the file is not online yet: later
      }
      const url = (m.kind === 'wa' ? WA_REAL() : SMS_REAL()) + m.query;
      let r;
      try { r = await fetch(url, { method: m.method, headers: JSON.parse(m.headers), body: m.method === 'GET' ? undefined : m.body, signal: AbortSignal.timeout(20000) }); }
      catch { db.prepare('UPDATE msg SET tries = tries + 1 WHERE id = ?').run(m.id); break; }   // no internet: all wait, in order
      const t = (await r.text()).slice(0, 500);
      db.prepare('UPDATE msg SET sent = ?, result = ?, tries = tries + 1 WHERE id = ?').run(new Date().toISOString(), (r.ok ? 'ok ' : 'failed ') + r.status + ' ' + t, m.id);
    }
    db.prepare('DELETE FROM msg WHERE sent IS NOT NULL AND sent < ?').run(new Date(Date.now() - 30 * 86400000).toISOString());
  } catch (e) { console.error('outbox', e.message); } finally { busy = false; }
}
function start(port = Number(env('OUTBOX_PORT') || 4110)) {
  open(); server().listen(port, '127.0.0.1');
  setInterval(tick, 5000); tick();
}
module.exports = { start, open, server, tick, _db: () => db };
