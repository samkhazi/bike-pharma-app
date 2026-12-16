'use strict';
// Sam 16 Dec: online, every change goes to the shop server; reads stay here; shop away = a clear message
const test = require('node:test'), assert = require('node:assert'), http = require('node:http');
process.env.SHOP_MODE = 'online'; process.env.SYNC_KEY = 'k'.repeat(40);
const L = require('../server/shoplink');
const listen = h => new Promise(r => { const s = http.createServer(h).listen(0, '127.0.0.1', () => r(s)); });
test('changes go to the shop, reads and the attendance stay', async () => {
  let got = null;
  const shop = await listen((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => { got = { m: req.method, url: req.url, b, on: req.headers['x-bs-online'], c: req.headers.cookie };
    res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': 'a=b' }); res.end('{"ok":1}'); }); });
  process.env.SHOP_URL = 'http://127.0.0.1:' + shop.address().port;
  process.env.SHOP_SYNC_URL = process.env.SYNC_URL = 'http://127.0.0.1:1';   // no agents: the answer still goes
  const fail = (req, res, e) => { res.writeHead(e.status || 500); res.end(e.message); };
  const front = await listen((req, res) => { const u = new URL(req.url, 'http://x'); if (L.wants(req, u)) return L.forward(req, res, fail); res.end('local'); });
  const base = 'http://127.0.0.1:' + front.address().port;
  let r = await fetch(base + '/p/admin/api/bill', { method: 'POST', body: '{"x":1}', headers: { cookie: 'bs_gate=t' } });
  assert.strictEqual(r.status, 200); assert.strictEqual(await r.text(), '{"ok":1}'); assert.strictEqual(r.headers.get('set-cookie'), 'a=b');
  assert.deepStrictEqual(got, { m: 'POST', url: '/p/admin/api/bill', b: '{"x":1}', on: '1', c: 'bs_gate=t' });
  assert.strictEqual(await (await fetch(base + '/p/admin/api/state')).text(), 'local');
  assert.strictEqual(await (await fetch(base + '/attendance/mark', { method: 'POST', body: 'x' })).text(), 'local');
  shop.close(); await new Promise(r => setTimeout(r, 50));
  r = await fetch(base + '/p/admin/api/bill', { method: 'POST', body: '{}' });
  assert.strictEqual(r.status, 503); assert.match(await r.text(), /shop server cannot be reached/);
  front.close();
});
