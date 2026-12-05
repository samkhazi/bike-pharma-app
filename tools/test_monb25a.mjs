// 25a (Sam 2026-12-04): Mechanic onboarding. Bike Pharma branch = the mechanic's login at once (next BP-MECH code, a customer number
// becomes the mechanic, a staff number never); Bike Surgeon branch = a signed send to the panel (fake panel here checks the Ed25519
// signature with the key from /.well-known/bp-mech-onboard.pub), tried again when the panel is down, a 4xx is shown and not tried again.
// Who may: Manager and Admin, others only when the Admin switches it on. The log (state key monb) is read by staff, written by nobody but
// the server. Phone screens: home quick action, list with counts, form, both done screens, the duplicate note, Admin's staff switch.
// usage: node tools/test_monb25a.mjs   (own server on 3046 with a fresh database, fake Bike Surgeon panel on 3047)
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import http from 'node:http'; import crypto from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { openStore } from '../lib/store.mjs';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PORT = 3046, PANEL = 3047, BASE = 'http://127.0.0.1:' + PORT, SHOTS = process.argv[2] || '';
spawnSync('bash', ['-c', `for pid in $(pgrep -x node); do if tr "\\0" "\\n" < /proc/$pid/environ 2>/dev/null | grep -qx "PORT=${PORT}"; then kill $pid; fi; done; sleep 0.5`]);
const T = '/tmp/claude-0/bptest-monb25a'; fs.rmSync(T, { recursive: true, force: true }); fs.mkdirSync(T + '/pf', { recursive: true }); fs.mkdirSync(T + '/data', { recursive: true });
const ADMIN = 'sam25a@test.in', MGR = '9000000002', BIL = '9000000003', CUST = '9876500001', MECH = '9876500002', PW = 'Test@1234';
const run = (args) => new Promise(r => spawn('node', args, { env: { ...process.env, DATA_DIR: T + '/data' } }).on('exit', r));
for (const [id, n] of [[ADMIN, 'Sam Owner'], [MGR, 'Ganesh Manager'], [BIL, 'Ravi Kumar']]) await run(['--no-warnings', 'admin.mjs', 'add-admin', id, n, '--password', PW]);
{ const st = openStore(T + '/data'); const acc = JSON.parse(st.stateGet('accounts').json);
  acc[MGR] = { ...acc[MGR], role: 'manager', label: 'Manager', sid: 'BP-HQ-MGR-001' }; acc[BIL] = { ...acc[BIL], role: 'billing', label: 'Billing', sid: 'BP-HQ-BIL-004' };
  acc[CUST] = { role: 'customer', name: 'Kiran Customer', label: 'Customer', sub: 'Customer account', status: 'active', joined: '01 Nov 2026' };
  acc[MECH] = { role: 'mechanic', name: 'Old Mech', label: 'Mechanic', shop: 'Old Garage', area: 'Haveri', code: 'BP-MECH-2005', status: 'active', joined: '01 Oct 2026' };
  st.write({ accounts: JSON.stringify(acc) }); st.close(); }

// the fake Bike Surgeon panel: checks the signature like the real front door (key from our /.well-known, 5 minute window)
let mode = 'ok'; const got = [], added = new Set(); let pubPem = '';
const panel = http.createServer((q, r) => { const c = []; q.on('data', d => c.push(d)); q.on('end', async () => {
  const raw = Buffer.concat(c).toString('utf8'), ts = q.headers['x-bp-ts'] || '', sig = q.headers['x-bp-sig'] || '';
  if (!pubPem) pubPem = await (await fetch(BASE + '/.well-known/bp-mech-onboard.pub')).text();
  let good = false; try { good = crypto.verify(null, Buffer.from(ts + '.' + raw), crypto.createPublicKey(pubPem), Buffer.from(sig, 'base64')); } catch {}
  const fresh = Math.abs(Date.now() / 1000 - +ts) < 300; let j = null; try { j = JSON.parse(raw); } catch {}
  got.push({ good, fresh, j, path: q.url });
  const send = (code, o) => { r.writeHead(code, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (!good || !fresh) return send(401, { ok: false, error: 'The signature does not match.' });
  if (mode === 'down') return send(503, { ok: false, error: 'busy' });
  if (mode === 'refuse') return send(400, { ok: false, error: 'This mobile number is blocked in the panel.' });
  if (mode === 'old') return send(404, { error: 'Not found.' });   // the panel before its update: its chatbot answers /__pub/* with 404
  const seen = added.has(j.id); added.add(j.id);
  send(200, { ok: true, status: seen ? 'exists' : 'added', panel_id: 'P-' + j.id, verified: j.by.mobile === MGR });
}); }).listen(PANEL);

const env = { ...process.env, PORT: String(PORT), DATA_DIR: T + '/data', FILES_DIR: T + '/pf', PHOTO_AI: 'off', PUBLIC_DIR: 'public', OTP_MODE: 'fixed',
  MECH_ONB_URL: 'http://127.0.0.1:' + PANEL + '/__pub/mech-onboard', MECH_ONB_TICK: '400', MECH_ONB_RETRY: '1500,1500,1500', TEST_MECH_PHONE: 'off' };   // 25c's test mechanic has its own test
let srv; const start = async (extra = {}) => { srv = spawn('node', ['--no-warnings', 'server.mjs'], { env: { ...env, ...extra }, stdio: 'ignore' }); await new Promise(r => setTimeout(r, 1600)); };
const stop = async () => { if (srv) { srv.kill(); await new Promise(r => setTimeout(r, 600)); } };
const call = async (p, b, cookie = '') => { const r = await fetch(BASE + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).join('; '), m = /bp_s=([a-f0-9]+)/.exec(sc); let j = {}; try { j = await r.json(); } catch {} return { j, status: r.status, cookie: m ? 'bp_s=' + m[1] : '' }; };
const login = async id => (await call('/api/login', { id, password: PW })).cookie;
const custLogin = async id => { await call('/api/otp', { id }); return (await call('/api/login', { id, otp: '123456' })).cookie; };
const monb = async ck => (await call('/api/sync?since=0', null, ck)).j.changed.monb;
const wait = ms => new Promise(r => setTimeout(r, ms));
let b;
try {
  await start();
  const A = await login(ADMIN), G = await login(MGR), R = await login(BIL);
  ok(A && G && R, 'Admin, Manager and Billing log in');
  // the public key: the server answers it, the same text is in the site folder for nginx, the private key stays in data/ (0600)
  const pr = await fetch(BASE + '/.well-known/bp-mech-onboard.pub'); const pem = await pr.text();
  ok(pr.status === 200 && /^-----BEGIN PUBLIC KEY-----/.test(pem) && crypto.createPublicKey(pem).asymmetricKeyType === 'ed25519', 'public key at /.well-known/bp-mech-onboard.pub (Ed25519)');
  ok(fs.readFileSync(path.join('.well-known', 'bp-mech-onboard.pub'), 'utf8') === pem, '...and the same file in the site folder for nginx');
  const kst = fs.statSync(T + '/data/bp-mech-onboard.key'); ok((kst.mode & 0o777) === 0o600, 'private key in data/ with mode 600');
  ok(!/PRIVATE/.test(pem), 'no private key in what is served');

  // who may
  let r = await call('/api/mech/onboard', { br: 'bp', mobile: '9845022334', name: 'Ramesh K', garage: 'Ramesh Auto Works', area: 'Halageri Road' }, R);
  ok(r.status === 403 && /not switched on/.test(r.j.error || ''), 'Billing without the switch: refused (' + r.status + ')');
  r = await call('/api/mech/onboard', { br: 'bp', mobile: '9845022334', name: 'Ramesh K', garage: 'Ramesh Auto Works', area: 'Halageri Road' });
  ok(r.status === 401, 'no login: refused');
  const C = await custLogin(CUST); r = await call('/api/mech/onboard', { br: 'bp', mobile: '9845022334', name: 'X', garage: 'Y', area: 'Z' }, C);
  ok(C && r.status === 403, 'customer: refused');

  // the form's checks
  for (const [b2, want] of [[{ br: 'xx', mobile: '9845022334', name: 'A B', garage: 'G G', area: 'A A' }, /Pick the branch/], [{ br: 'bp', mobile: '12345', name: 'A B', garage: 'G G', area: 'A A' }, /10-digit/], [{ br: 'bp', mobile: '9845022334', name: '', garage: 'G G', area: 'A A' }, /name/],
    [{ br: 'bp', mobile: '9845022334', name: 'A B', garage: '', area: 'A A' }, /garage/], [{ br: 'bp', mobile: '9845022334', name: 'A B', garage: 'G G', area: '' }, /area/], [{ br: 'bp', mobile: '9845022334', name: 'A B', garage: 'G G', area: 'A A', gstin: '29ABC' }, /GSTIN/]]) {
    r = await call('/api/mech/onboard', b2, G); ok(want.test(r.j.error || ''), 'form check: ' + (r.j.error || JSON.stringify(r.j)));
  }
  r = await call('/api/mech/onboard', { br: 'bp', mobile: BIL, name: 'A B', garage: 'G G', area: 'A A' }, G);
  ok(/staff login \(Ravi Kumar, Billing\)/.test(r.j.error || ''), 'a staff number is refused, saying whose: ' + r.j.error);
  r = await call('/api/mech/onboard', { br: 'bp', mobile: MECH, name: 'A B', garage: 'G G', area: 'A A' }, G);
  ok(/already a Bike Pharma mechanic: Old Mech, Old Garage \(BP-MECH-2005\)/.test(r.j.error || ''), 'an existing mechanic is refused, saying who: ' + r.j.error);

  // Bike Pharma: the login at once
  r = await call('/api/mech/onboard', { br: 'bp', mobile: '+91 98450 22334', name: 'Ramesh <b>K</b>', garage: 'Ramesh Auto Works', area: 'Halageri Road, Ranebennur', address: 'Shop 4', gstin: '29abcde1234f1z5', lat: 14.6201, lng: 75.621 }, G);
  ok(r.j.ok && r.j.row && r.j.row.id === 'BPMO-1' && r.j.row.code === 'BP-MECH-2006' && r.j.row.br === 'bp' && !r.j.row.ps, 'Bike Pharma: saved as BPMO-1 with the next code BP-MECH-2006 ' + JSON.stringify(r.j.row || r.j));
  ok(r.j.row && r.j.row.m.mob === '9845022334' && r.j.row.m.gst === '29ABCDE1234F1Z5' && !/[<>]/.test(r.j.row.m.n) && r.j.row.by.n === 'Ganesh Manager', '...number without +91, GSTIN in capitals, no HTML in the name, onboarded by Ganesh');
  let acc = (await call('/api/sync?since=0', null, A)).j.changed.accounts;
  const nm = acc['9845022334'];
  ok(nm && nm.role === 'mechanic' && nm.code === 'BP-MECH-2006' && nm.status === 'active' && nm.shop === 'Ramesh Auto Works' && nm.gst === '29ABCDE1234F1Z5' && nm.onb === 'BPMO-1', 'the mechanic login is in the accounts at once');
  { await call('/api/otp', { id: '9845022334' }); const lr = await call('/api/login', { id: '9845022334', otp: '123456' }); ok(lr.j.user && lr.j.user.role === 'mechanic' && lr.j.user.code === 'BP-MECH-2006', 'the new mechanic logs in with OTP as a mechanic'); }
  r = await call('/api/mech/onboard', { br: 'bp', mobile: CUST, name: 'Kiran B', garage: 'Kiran Two Wheeler', area: 'Ranebennur' }, A);
  acc = (await call('/api/sync?since=0', null, A)).j.changed.accounts;
  ok(r.j.ok && r.j.row.code === 'BP-MECH-2007' && r.j.row.was === 'customer' && acc[CUST].role === 'mechanic' && acc[CUST].joined === '01 Nov 2026', 'a customer number becomes the mechanic (joined date kept), by Admin');
  r = await call('/api/mech/onboard', { br: 'bp', mobile: '9845022334', name: 'A B', garage: 'G G', area: 'A A' }, G);
  ok(/already a Bike Pharma mechanic: Ramesh .*\(BP-MECH-2006\), onboarded by Ganesh on/.test(r.j.error || ''), 'the same number again: refused, saying who onboarded it: ' + r.j.error);

  // Bike Surgeon: a signed send
  r = await call('/api/mech/onboard', { br: 'bs', mobile: '9900145678', name: 'Imran Pasha', garage: 'Pasha Bike Care', area: 'Byadgi', lat: 14.67, lng: 75.48 }, G);
  const g1 = got[got.length - 1];
  ok(r.j.ok && r.j.row.br === 'bs' && r.j.row.ps === 'sent' && r.j.row.pid === 'P-BPMO-3' && r.j.row.pst === 'added' && r.j.row.pv === true, 'Bike Surgeon: sent at once, the panel answered added (verified, by Ganesh) ' + JSON.stringify(r.j.row || r.j));
  ok(g1 && g1.good && g1.fresh && g1.path === '/__pub/mech-onboard', 'the panel got a good Ed25519 signature over ts.body, fresh time');
  ok(g1 && g1.j && g1.j.id === 'BPMO-3' && g1.j.by.name === 'Ganesh Manager' && g1.j.by.mobile === MGR && g1.j.mech.mobile === '9900145678' && g1.j.mech.garage === 'Pasha Bike Care' && g1.j.mech.area === 'Byadgi' && g1.j.mech.address === '' && g1.j.mech.gstin === '' && g1.j.mech.lat === 14.67 && g1.j.mech.note === '' && !isNaN(Date.parse(g1.j.at)), 'the body is the agreed contract ' + JSON.stringify(g1 && g1.j));
  acc = (await call('/api/sync?since=0', null, A)).j.changed.accounts;
  ok(!acc['9900145678'], 'no Bike Pharma login for a Bike Surgeon mechanic');
  r = await call('/api/mech/onboard', { br: 'bs', mobile: '9900145678', name: 'X Y', garage: 'G G', area: 'A A' }, A);
  ok(/already sent to the Bike Surgeon panel: Imran Pasha, Pasha Bike Care, by Ganesh on/.test(r.j.error || ''), 'the same number to Bike Surgeon again: refused: ' + r.j.error);
  r = await call('/api/mech/onboard', { br: 'bs', mobile: '9845022334', name: 'Ramesh K', garage: 'Ramesh Auto Works', area: 'Halageri' }, A);
  ok(r.j.ok && r.j.row.ps === 'sent' && r.j.row.pv === false, 'a Bike Pharma mechanic can also be sent to Bike Surgeon (by Admin: not verified at once)');

  // the panel before its update (404), then down (503): waiting, then sent by itself
  mode = 'old'; const n0 = got.length;
  r = await call('/api/mech/onboard', { br: 'bs', mobile: '9900111222', name: 'Basavaraj H', garage: 'BH Auto', area: 'Motebennur' }, G);
  ok(r.j.ok && r.j.row.ps === 'wait' && got.length === n0 + 1, 'panel before its update (404): saved, "Waiting to send" ' + (r.j.row && r.j.row.ps));
  const wid = r.j.row.id; await wait(1500); for (let i = 0; i < 15 && got.length < n0 + 2; i++) await wait(200);   // retry after 1.5 s, on the next 0.4 s tick
  ok(got.length >= n0 + 2 && (await monb(G)).find(x => x.id === wid).ps === 'wait', 'a 404 is tried again by itself (' + (got.length - n0) + ' tries)');
  mode = 'down'; await wait(2500);
  ok(got.length >= n0 + 2 && (await monb(G)).find(x => x.id === wid).ps === 'wait', 'tried again by itself, still waiting while the panel is down (' + (got.length - n0) + ' tries)');
  mode = 'ok'; await wait(2600);
  let row = (await monb(G)).find(x => x.id === wid);
  ok(row && row.ps === 'sent' && row.pid === 'P-' + wid, 'the panel is back: sent by itself ' + JSON.stringify(row && { ps: row.ps, pid: row.pid }));
  // the panel says no (4xx): shown, not tried again; Send again works when the panel takes it
  mode = 'refuse'; const n1 = got.length;
  r = await call('/api/mech/onboard', { br: 'bs', mobile: '9900133344', name: 'Mahesh H', garage: 'Sri Sai Garage', area: 'Haveri' }, G);
  ok(r.j.ok && r.j.row.ps === 'error' && r.j.row.err === 'This mobile number is blocked in the panel.', 'panel refuses: the row shows its sentence ' + (r.j.row && r.j.row.err));
  await wait(2000); ok(got.length === n1 + 1, 'a refused one is not tried again by itself');
  mode = 'ok'; r = await call('/api/mech/onboard/send', { id: r.j.row.id }, G);
  ok(r.j.ok && r.j.row.ps === 'sent', 'Send again: now in the panel');
  r = await call('/api/mech/onboard/send', { id: 'BPMO-99' }, G); ok(r.status === 404, 'Send again of an unknown row: 404');
  r = await call('/api/mech/onboard/send', { id: wid }, R); ok(r.status === 403, 'Send again needs the option too');

  // the log: staff read it, nobody writes it; customers and mechanics never get it
  let L = await monb(G);
  ok(Array.isArray(L) && L.length === 6 && L[0].id === 'BPMO-6' && L[5].id === 'BPMO-1', 'staff get the log, newest first (' + (L && L.length) + ' rows)');
  ok((await monb(R)).length === 6, 'Billing staff read it too (the app shows it only with the option)');
  const rev = (await call('/api/sync?since=0', null, A)).j.rev;
  r = await call('/api/sync', { base: rev, changes: { monb: [] } }, A);
  ok(Array.isArray(r.j.changed.monb) && r.j.changed.monb.length === 6 && (await monb(A)).length === 6, 'an app push of the log is refused, even from Admin; the server sends the truth back');
  ok(!('monb' in (await call('/api/sync?since=0', null, C)).j.changed), 'a customer (now mechanic) login never gets the log');

  // the Admin switches it on for Billing (staff options): allowed then
  const so = (await call('/api/sync?since=0', null, A)).j;
  r = await call('/api/sync', { base: so.rev, changes: { staffOpts: { [BIL]: { monb: true } } } }, A);
  r = await call('/api/mech/onboard', { br: 'bp', mobile: '9845099999', name: 'Manju', garage: 'Manju Garage', area: 'Ranebennur' }, R);
  ok(r.j.ok && r.j.row.by.n === 'Ravi Kumar', 'Admin switched it on for Billing: Ravi can onboard');
  r = await call('/api/sync', { base: (await call('/api/sync?since=0', null, A)).j.rev, changes: { staffOpts: { [BIL]: { monb: true }, [MGR]: { monb: false } } } }, A);
  r = await call('/api/mech/onboard', { br: 'bp', mobile: '9845088888', name: 'Off Test', garage: 'G G', area: 'A A' }, G);
  ok(r.status === 403, 'switched off for the Manager: refused');
  await call('/api/sync', { base: (await call('/api/sync?since=0', null, A)).j.rev, changes: { staffOpts: { [BIL]: { monb: true } } } }, A);

  // a restart keeps the key and finishes waiting sends
  mode = 'down'; r = await call('/api/mech/onboard', { br: 'bs', mobile: '9900155566', name: 'After Restart', garage: 'AR Garage', area: 'Ranebennur' }, G);
  const rid = r.j.row.id; ok(r.j.row.ps === 'wait', 'waiting before the restart');
  await stop(); mode = 'ok'; pubPem = ''; await start();
  ok((await (await fetch(BASE + '/.well-known/bp-mech-onboard.pub')).text()) === pem, 'after a restart: the same key');
  await wait(2500);
  ok((await monb(await login(MGR))).find(x => x.id === rid).ps === 'sent', 'after a restart: the waiting send goes through by itself');
  // 3 days without the panel = given up (here 1 second), Send again later
  await stop(); mode = 'down'; await start({ MECH_ONB_GIVEUP: '1000' });
  const G2 = await login(MGR); r = await call('/api/mech/onboard', { br: 'bs', mobile: '9900177788', name: 'Gave Up', garage: 'GU Garage', area: 'Byadgi' }, G2);
  const gid = r.j.row.id; await wait(3500);
  row = (await monb(G2)).find(x => x.id === gid);
  ok(row.ps === 'gave' && /could not be reached for 3 days/.test(row.err || ''), 'never reached: given up with a plain note ' + JSON.stringify({ ps: row.ps, err: row.err }));
  await stop(); mode = 'ok'; await start();

  // the phone screens
  b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto(BASE + '/app.html', { waitUntil: 'load' });
  await p.evaluate(async a => { await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a, password: 'Test@1234' }) }); }, MGR);
  await p.goto(BASE + '/app.html', { waitUntil: 'load' }); await p.waitForFunction(() => typeof S !== 'undefined' && S.user && S.stack && S.stack.length, null, { timeout: 15000 });
  const txt = () => p.evaluate(() => { const e = [...document.querySelectorAll('#vp .screen')].pop(); return e ? e.innerText : ''; });
  await p.waitForTimeout(800);
  const home = await txt();
  ok(/Mechanic onboarding/.test(home) && /\d+ today/.test(home), 'Manager home: the Mechanic onboarding quick action with today\'s count');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/1-home.png' });
  await p.evaluate(() => go('monb')); await p.waitForTimeout(700);
  let t = await txt();
  ok(/Mechanics our team onboarded, newest first/.test(t) && /Today\s*\n?\s*8/.test(t) && /This month\s*\n?\s*8/.test(t) && /Total\s*\n?\s*8/.test(t), 'list: Today, This month and Total count the onboarded ones (refused and given-up rows not counted)');
  ok(/BP 3 · BS 5/.test(t) && /All 8/.test(t) && /Bike Pharma 3/.test(t) && /Bike Surgeon 5/.test(t), 'list: the Bike Pharma / Bike Surgeon split and the filter counts');
  ok(/This month by staff/.test(t) && /Ganesh\s*5/.test(t) && /Sam\s*2/.test(t) && /Ravi\s*1/.test(t), 'list: this month by staff');
  ok(/Waiting to send|In the panel/.test(t) && /Not sent/.test(t) && /Bike Surgeon/.test(t), 'list rows show the branch and the panel status');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/2-list.png' });
  await p.evaluate(() => { S.ui.mof = 'bs'; refresh(); }); t = await txt();
  ok(!/Kiran B/.test(t) && /Imran Pasha/.test(t), 'filter Bike Surgeon shows only Bike Surgeon rows');
  await p.evaluate(() => { S.ui.mof = 'all'; refresh(); moNew(); }); await p.waitForTimeout(600);
  t = await txt(); ok(/Onboard a mechanic/.test(t) && /Ranebennur\. Gets a Bike Pharma mechanic login/.test(t) && /Goes to the Bike Surgeon panel list/.test(t), 'form: branch cards first');
  await p.fill('#mo1', '98450 22334'); await p.waitForTimeout(150);
  ok(/already a Bike Pharma mechanic: Ramesh .*BP-MECH-2006/.test(await p.evaluate(() => document.getElementById('moDup').innerText)), 'form: typing a mechanic number shows who has it');
  await p.fill('#mo1', '9845077777'); await p.fill('#mo2', 'Suresh Patil'); await p.fill('#mo3', 'Patil Motors'); await p.fill('#mo4', 'Station Road, Ranebennur'); await p.fill('#mo6', '29ABCDE1234F1Z5');
  ok(/Suresh logs in to the Bike Pharma app with this number and OTP/.test(await p.evaluate(() => document.getElementById('moDup').innerText)), 'form: the login hint uses the name');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/3-form.png' });
  await p.click('.foot .btn'); await p.waitForFunction(() => cur().s === 'monbdone', null, { timeout: 10000 }); await p.waitForTimeout(500);
  t = await txt();
  ok(/Suresh Patil is onboarded/.test(t) && /Bike Pharma · Ranebennur/.test(t) && /BP-MECH-2009/.test(t) && /Login ready/.test(t) && /98450 77777 and the OTP/.test(t) && /Verified badge still comes only from purchases/.test(t), 'Bike Pharma done screen: code, login ready');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/4-done-bp.png' });
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => (ACC()['9845077777'] || {}).code === 'BP-MECH-2009'), 'the new login reaches the app by sync');
  await p.evaluate(() => moAnother()); await p.waitForTimeout(400);
  await p.evaluate(() => { S.ui.moF.br = 'bs'; refresh(); });
  await p.fill('#mo1', '9900166677'); await p.fill('#mo2', 'Arif Khan'); await p.fill('#mo3', 'Khan Auto'); await p.fill('#mo4', 'Byadgi');
  ok(/The Bike Surgeon panel keeps the mechanic under this number/.test(await p.evaluate(() => document.getElementById('moDup').innerText)), 'form: Bike Surgeon hint');
  await p.click('.foot .btn'); await p.waitForFunction(() => cur().s === 'monbdone', null, { timeout: 12000 }); await p.waitForTimeout(400);
  t = await txt();
  ok(/Arif Khan is onboarded/.test(t) && /Sent to the Bike Surgeon panel list/.test(t) && /Waiting for Ganesh’s check|Verified in the panel/.test(t) && /No Bike Pharma login is made/.test(t), 'Bike Surgeon done screen: in the panel');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/5-done-bs.png' });
  await p.evaluate(() => moDone()); await p.waitForTimeout(500);
  ok(await p.evaluate(() => cur().s === 'monb') && /Arif Khan/.test(await txt()), 'Done goes back to the list, the new row is there');
  // an empty field: the app says it before sending
  await p.evaluate(() => moNew()); await p.waitForTimeout(300); await p.fill('#mo1', '9845012345'); await p.click('.foot .btn'); await p.waitForTimeout(300);
  ok(/Enter the mechanic’s name/.test(await txt()) && await p.evaluate(() => cur().s === 'monbnew'), 'form: a missing name is shown, nothing sent');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await ctx.close();
  // Admin: the per-staff switch with its note (Billing has it on from above)
  const c2 = await b.newContext({ viewport: { width: 400, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1 }); const p2 = await c2.newPage();
  await p2.goto(BASE + '/app.html', { waitUntil: 'load' });
  await p2.evaluate(async a => { await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a, password: 'Test@1234' }) }); }, ADMIN);
  await p2.goto(BASE + '/app.html', { waitUntil: 'load' }); await p2.waitForFunction(() => typeof S !== 'undefined' && S.user && S.stack && S.stack.length, null, { timeout: 15000 });
  await p2.evaluate(k => go('staffopts', { k }), BIL); await p2.waitForTimeout(600);
  const t2 = await p2.evaluate(() => [...document.querySelectorAll('#vp .screen')].pop().innerText);
  ok(/Mechanic onboarding/.test(t2) && /New · add mechanics for Bike Pharma or Bike Surgeon/.test(t2) && /Manager and Admin have it by default/.test(t2), 'Admin › Staff › Options: the Mechanic onboarding switch and its note');
  ok(await p2.evaluate(k => optOn(k, 'billing', OPT_ALL.find(o => o[0] === 'monb')), BIL), '...on for Ravi (Billing), as the Admin set it');
  await p2.evaluate(() => go('aopts')); await p2.waitForTimeout(500);
  ok(/Mechanic onboarding/.test(await p2.evaluate(() => [...document.querySelectorAll('#vp .screen')].pop().innerText)), 'Admin All options: Mechanic onboarding under Mechanics');
  await c2.close();
} catch (e) { ok(false, 'crashed: ' + (e && e.stack || e)); }
finally { if (b) await b.close(); await stop(); panel.close(); }
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
