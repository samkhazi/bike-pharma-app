'use strict';
// the shop's WhatsApp queue: answers "queued" at once, sends in order when SmartPing answers, waits for a picture to be online
const assert = require('node:assert'), http = require('node:http'), fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'obx-'));
process.env.OUTBOX_DB = path.join(dir, 'o.db');
const listen = h => new Promise(r => { const s = http.createServer(h).listen(0, '127.0.0.1', () => r(s)); });
(async () => {
  const got = []; let picture = false;
  const sp = await listen((req, res) => { if (req.method === 'HEAD') { res.statusCode = picture ? 200 : 404; return res.end(); }
    let b = ''; req.on('data', d => b += d); req.on('end', () => { got.push(req.url.startsWith('/sms') ? 'sms' + req.url.slice(4) : JSON.parse(b).campaignName); res.end('{"success":true}'); }); });
  const base = 'http://127.0.0.1:' + sp.address().port;
  const O = require('../sync/outbox'); O.open(); const srv = O.server(); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const ob = 'http://127.0.0.1:' + srv.address().port;
  process.env.OUTBOX_WA_URL = 'http://127.0.0.1:1/wa';   // internet off
  let r = await (await fetch(ob + '/wa', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ campaignName: 'jc_created' }) })).json();
  assert.strictEqual(r.success, true);
  await fetch(ob + '/wa', { method: 'POST', body: JSON.stringify({ campaignName: 'bill_receipt_live', media: { url: base + '/bills/b1.jpg' } }) });
  r = await (await fetch(ob + '/sms?numbers=9&message=hi')).json(); assert.strictEqual(r.return, true);
  await O.tick(); assert.deepStrictEqual(got, []);
  process.env.OUTBOX_WA_URL = base + '/wa'; process.env.OUTBOX_SMS_URL = base + '/sms';   // internet back, picture not online yet
  await O.tick(); assert.deepStrictEqual(got, ['jc_created', 'sms?numbers=9&message=hi']);
  picture = true; await O.tick(); assert.deepStrictEqual(got, ['jc_created', 'sms?numbers=9&message=hi', 'bill_receipt_live']);
  const st = await (await fetch(ob + '/status')).json(); assert.strictEqual(st.waiting, 0);
  console.log('PASS'); process.exit(0);
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
