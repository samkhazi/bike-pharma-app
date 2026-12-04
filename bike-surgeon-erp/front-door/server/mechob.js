// Mechanic onboarding from the Bike Pharma app (Sam 4 Dec 2026 18:52 IST, Figma P1-P4): Ganesh (or other Bike Pharma staff)
// onboards a mechanic for the Bike Surgeon branch in the Bike Pharma app, and Bike Pharma's server sends it here:
//   POST /__pub/mech-onboard   body {id: "BPMO-<n>", at, by: {name, mobile}, mech: {name, mobile, garage, area, address, gstin, lat, lng, note}}
//   X-BP-Ts: Unix seconds, X-BP-Sig: base64 Ed25519 signature of `${ts}.${rawBody}`
// No password to paste anywhere: Bike Pharma's public key is read from https://bikepharma.com/.well-known/bp-mech-onboard.pub
// (MECH_OB_KEY_URL in .env to change it), kept a day, read again once on a signature that does not match (at most once a minute).
// A request more than 5 minutes old or new is refused. The checked mechanic goes to the admin panel on this server only
// (/api/pub/mech-onboard), which keeps the list (server/counter.js). Answers: 200 {ok, status: added | exists, panel_id, name,
// verified}; 4xx {ok: false, error} = the app shows the sentence and stops; 5xx = the app tries again later (also while the key
// cannot be read, e.g. before bikepharma.com has it).
'use strict';
const crypto = require('node:crypto');
const { PORTALS } = require('./portals');

const env = k => String(process.env[k] || '').trim();
const KEY_URL = () => env('MECH_OB_KEY_URL') || 'https://bikepharma.com/.well-known/bp-mech-onboard.pub';
let KEY = null, KEY_AT = 0, TRY_AT = 0;
async function key(fresh) {
  const t = Date.now();
  if (KEY && !fresh && t - KEY_AT < 864e5) return KEY;
  if (t - TRY_AT < (KEY ? 60e3 : 10e3)) return KEY;   // at most one read a minute (10 s while there is none)
  TRY_AT = t;
  try {
    const r = await fetch(KEY_URL(), { signal: AbortSignal.timeout(8000) });
    // a move to www. (or back) is fine; anywhere else is not Bike Pharma's key
    const want = new URL(KEY_URL()), got = new URL(r.url || KEY_URL()), host = h => h.replace(/^www\./, '');
    if (got.protocol !== want.protocol || host(got.hostname) !== host(want.hostname)) throw new Error('the key moved to ' + got.host);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const k = crypto.createPublicKey((await r.text()).slice(0, 4096));
    if (k.asymmetricKeyType !== 'ed25519') throw new Error('not an Ed25519 key');
    KEY = k; KEY_AT = t;
  } catch (e) { console.error("Mechanic onboarding: Bike Pharma's key could not be read:", e.message); }
  return KEY;
}
const good = (k, data, sig) => { try { return crypto.verify(null, data, k, sig); } catch { return false; } };

// a few per minute are plenty (the app sends one mechanic at a time and tries again later)
const HITS = new Map();
function hit(req) {
  const a = String(req.socket.remoteAddress || '').replace(/^::ffff:/, ''), local = a === '127.0.0.1' || a === '::1' || a === '';
  const ip = local ? String(req.headers['cf-connecting-ip'] || req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0]).trim() || a : a;
  const t = Date.now(), w = Math.floor(t / 60e3);
  if (HITS.size > 5000) HITS.clear();
  const e = HITS.get(ip);
  if (!e || e.w !== w) { HITS.set(ip, { w, n: 1 }); return true; }
  return ++e.n <= 30;
}
function send(res, status, v) {
  const b = Buffer.from(JSON.stringify(v));
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': b.length, 'x-content-type-options': 'nosniff',
    ...(status === 413 ? { connection: 'close' } : {}) });
  res.end(b);
}
// a body above the limit is read to its end and dropped, so the app gets the 413 (and stops) rather than a cut connection (it would retry)
const raw = (req, limit) => new Promise((resolve, reject) => {
  const big = () => Object.assign(new Error('Too large.'), { status: 413 });
  if (Number(req.headers['content-length'] || 0) > limit * 4) { req.resume(); return reject(big()); }
  let n = 0; const parts = [];
  req.on('data', d => { n += d.length; if (n <= limit) parts.push(d); });
  req.on('end', () => (n > limit ? reject(big()) : resolve(Buffer.concat(parts))));
  req.on('error', reject);
});

async function handle(req, res) {
  if (req.method !== 'POST') return send(res, 405, { ok: false, error: 'Send the mechanic with POST.' });
  if (!hit(req)) return send(res, 503, { ok: false, error: 'Too many at once: try again in a minute.' });
  let buf;
  try { buf = await raw(req, 16384); } catch (e) { return send(res, e.status || 400, { ok: false, error: e.status === 413 ? 'The request is too large.' : 'The request could not be read.' }); }
  const ts = String(req.headers['x-bp-ts'] || '').trim(), sig = String(req.headers['x-bp-sig'] || '').trim();
  if (!/^\d{9,11}$/.test(ts) || !/^[A-Za-z0-9+/]{80,90}={0,2}$/.test(sig)) return send(res, 401, { ok: false, error: 'The request is not signed by Bike Pharma.' });
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return send(res, 401, { ok: false, error: "The request's time is more than 5 minutes off: check the clock of the Bike Pharma server." });
  const k = await key(false);
  if (!k) return send(res, 503, { ok: false, error: "Bike Pharma's key cannot be read just now: try again later." });
  const data = Buffer.concat([Buffer.from(ts + '.', 'utf8'), buf]), s = Buffer.from(sig, 'base64'), body = buf.toString('utf8');   // the bytes as sent
  let ok = good(k, data, s);
  if (!ok) { const k2 = await key(true); if (k2 && k2 !== k) ok = good(k2, data, s); }
  if (!ok) return send(res, 401, { ok: false, error: "The signature does not match Bike Pharma's key." });
  try { const v = JSON.parse(body); if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('no object'); }
  catch { return send(res, 400, { ok: false, error: 'The body must be one JSON object.' }); }
  // the admin panel on this server keeps the list; anything but its own answer = try again later
  try {
    const r = await fetch(`http://127.0.0.1:${PORTALS.admin.port}/api/pub/mech-onboard`, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => null);
    if (!j || typeof j.ok !== 'boolean' || (j.ok && r.status !== 200) || r.status === 404) return send(res, 503, { ok: false, error: 'The panel is being updated: try again later.' });
    return send(res, r.status, j);
  } catch (e) {
    console.error('Mechanic onboarding: the admin panel:', e.message);
    return send(res, 503, { ok: false, error: 'The panel is not answering just now: try again later.' });
  }
}

module.exports = { handle };
