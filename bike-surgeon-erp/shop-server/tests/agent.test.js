'use strict';
// two agents (shop + online) as child processes; the shop's writes reach the online mirror, also after the online side was away
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process'); const { DatabaseSync } = require('node:sqlite');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agt-')), KEY = 'k'.repeat(40);
const mk = f => { const d = new DatabaseSync(path.join(dir, f)); d.exec('CREATE TABLE bills (id INTEGER PRIMARY KEY, no TEXT, amt INTEGER)'); d.close(); return path.join(dir, f); };
const shopF = mk('shop.db'), webF = mk('web.db');
const run = (role, port, file, peer = '') => spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '../sync/agent.js')],
  { env: { ...process.env, SYNC_ROLE: role, SYNC_KEY: KEY, SYNC_PORT: String(port), SYNC_FILES: 'admin=' + file, SYNC_PEER: peer }, stdio: ['ignore', fs.openSync(path.join(dir, role + '.log'), 'a'), fs.openSync(path.join(dir, role + '.log'), 'a')] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch {} await sleep(100); } return false; };
const webRows = () => { const d = new DatabaseSync(webF, { readOnly: true }); const r = d.prepare('SELECT no FROM bills ORDER BY id').all().map(x => x.no); d.close(); return r; };

(async () => {
  let web = run('online', 4291, webF); const shop = run('shop', 4290, shopF, 'http://127.0.0.1:4291');
  await sleep(700);
  const s = new DatabaseSync(shopF); s.exec('PRAGMA busy_timeout=5000');
  await until(() => s.prepare("SELECT 1 FROM sqlite_master WHERE name LIKE '_sync_i_bills%'").get());
  s.exec("INSERT INTO bills (no, amt) VALUES ('BS2627/1', 100)");
  assert.ok(await until(() => webRows().join() === 'BS2627/1'), 'first bill online');
  web.kill(); await sleep(300);                                   // internet off
  s.exec("INSERT INTO bills (no, amt) VALUES ('BS2627/2', 50); UPDATE bills SET amt = 90 WHERE no = 'BS2627/1'; INSERT INTO bills (no, amt) VALUES ('BS2627/3', 70); DELETE FROM bills WHERE no = 'BS2627/3';");
  await sleep(1500);
  web = run('online', 4291, webF);                                // internet back
  assert.ok(await until(() => webRows().join() === 'BS2627/1,BS2627/2', 20000), 'caught up: ' + webRows().join());
  console.log('caught up');
  const st = await (await fetch('http://127.0.0.1:4290/status', { headers: { 'x-sync-key': KEY } })).json();
  assert.strictEqual(st.peerOk, true);
  shop.kill(); web.kill(); s.close();
})().then(() => { console.log('PASS'); process.exit(0); }, e => { console.log('FAIL', e.message, e.cause && e.cause.message, dir); process.exit(1); });
