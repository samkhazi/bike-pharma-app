'use strict';
// the finder takes only a front door that says it is the shop server
const test = require('node:test'), assert = require('node:assert'), http = require('node:http');
const F = require('../find');
test('shop server found, an online front door is not', async () => {
  const s = http.createServer((req, res) => { res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(req.url === '/__gate/link' ? { mode: process.env.M } : {})); });
  await new Promise(r => s.listen(F.PORT, '127.0.0.1', r));
  process.env.M = 'shop'; assert.strictEqual(await F.find('127.0.0.1'), '127.0.0.1');
  assert.strictEqual(await F.scan(['127.0.0']), '127.0.0.1');
  process.env.M = 'online'; assert.strictEqual(await F.isShop('127.0.0.1'), false);
  s.close();
});
