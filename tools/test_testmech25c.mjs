// 25c (Sam 2026-12-05 10:23 IST): one test mechanic to show the mechanic app. The server makes it at start (a Bike Pharma onboarding by
// "Test login", left out of the counts), its OTP is fixed (made on the server, no SMS) and shows on its row in Mechanic onboarding.
// Customers never get the test garage; staff and the store review login do. Restart keeps the same mechanic and OTP; deleted = not
// made again; a real login on the number is never touched (next free 900000000x); TEST_MECH_PHONE=off = none.
// usage: node tools/test_testmech25c.mjs   (own server on 3048 with a fresh database each round)
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'node:fs'; import { spawn, spawnSync } from 'node:child_process';
import { openStore } from '../lib/store.mjs';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PORT = 3048, BASE = 'http://127.0.0.1:' + PORT, T = '/tmp/claude-0/bptest-tm25c';
spawnSync('bash', ['-c', `for pid in $(pgrep -x node); do if tr "\\0" "\\n" < /proc/$pid/environ 2>/dev/null | grep -qx "PORT=${PORT}"; then kill $pid; fi; done; sleep 0.5`]);
const ADMIN = 'sam25c@test.in', MGR = '9000000012', CUST = '9876500011', REV = '9000000001', REV_OTP = '424242', PW = 'Test@1234', TM = '9000000002';
const call = async (p, b, cookie = '') => { const r = await fetch(BASE + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).join('; '), m = /bp_s=([a-f0-9]+)/.exec(sc); let j = {}; try { j = await r.json(); } catch {} return { j, status: r.status, cookie: m ? 'bp_s=' + m[1] : '' }; };
const login = async id => (await call('/api/login', { id, password: PW })).cookie;
const otpLogin = async (id, otp) => { const a = await call('/api/otp', { id }); const b = await call('/api/login', { id, otp }); return { send: a.j, ...b }; };
const sync = async ck => (await call('/api/sync?since=0', null, ck)).j.changed || {};
const wait = ms => new Promise(r => setTimeout(r, ms));
let srv;
const fresh = async (setup) => {
  fs.rmSync(T, { recursive: true, force: true }); fs.mkdirSync(T + '/pf', { recursive: true }); fs.mkdirSync(T + '/data', { recursive: true });
  const run = (args) => new Promise(r => spawn('node', args, { env: { ...process.env, DATA_DIR: T + '/data' } }).on('exit', r));
  for (const [id, n] of [[ADMIN, 'Sam Owner'], [MGR, 'Ganesh Manager']]) await run(['--no-warnings', 'admin.mjs', 'add-admin', id, n, '--password', PW]);
  const st = openStore(T + '/data'); const acc = JSON.parse(st.stateGet('accounts').json);
  acc[MGR] = { ...acc[MGR], role: 'manager', label: 'Manager', sid: 'BP-HQ-MGR-001' };
  acc[CUST] = { role: 'customer', name: 'Kiran Customer', label: 'Customer', sub: 'Customer account', status: 'active', joined: '01 Nov 2026' };
  acc[REV] = { role: 'customer', name: 'Store Review', label: 'Customer', sub: 'Customer account', status: 'active', joined: '13 Nov 2026' };
  acc['9876500012'] = { role: 'mechanic', name: 'Raju', label: 'Mechanic', shop: 'Raju Garage', area: 'Haveri', code: 'BP-MECH-2007', status: 'active', joined: '01 Oct 2026' };
  if (setup) setup(acc); st.write({ accounts: JSON.stringify(acc) }); st.close();
};
const editStore = fn => { const st = openStore(T + '/data'); const acc = JSON.parse(st.stateGet('accounts').json); fn(acc); st.write({ accounts: JSON.stringify(acc) }); st.close(); };
const start = async (extra = {}) => { srv = spawn('node', ['--no-warnings', 'server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: T + '/data', FILES_DIR: T + '/pf', PHOTO_AI: 'off', PUBLIC_DIR: 'public', OTP_MODE: 'fixed', REVIEW_PHONE: REV, REVIEW_OTP: REV_OTP, MECH_ONB_URL: 'http://127.0.0.1:9/__pub/mech-onboard', ...extra }, stdio: 'ignore' }); await wait(1600); };
const stop = async () => { if (srv) { srv.kill(); await wait(600); srv = null; } };
let b;
try {
  // ---- round 1: a fresh shop
  await fresh(); await start();
  const A = await login(ADMIN), G = await login(MGR);
  ok(A && G, 'Admin and Manager log in');
  let S1 = await sync(A); const acc = S1.accounts || {}, t = acc[TM] || {}, rows = (S1.monb || []).filter(r => r.test === 1);
  ok(t.role === 'mechanic' && t.test === 1 && t.status === 'active' && t.code === 'BP-MECH-2008' && t.shop === 'Bike Pharma Test Garage' && t.area === 'Ranebennur' && t.name === 'Test Mechanic', 'test mechanic made at 9000000002 with the next code (BP-MECH-2008 after 2007)');
  const r = rows[0] || {};
  ok(rows.length === 1 && r.br === 'bp' && r.code === t.code && r.m && r.m.mob === TM && r.by && r.by.n === 'Test login' && /^\d{6}$/.test(r.otp || '') && t.onb === r.id, 'one onboarding row: Bike Pharma, by "Test login", same code, a 6-digit OTP');
  const OTP = r.otp;
  // the test OTP logs in as the mechanic; the shop's normal fixed dev OTP and a wrong one do not
  if (OTP !== '123456') { const w = await otpLogin(TM, '123456'); ok(!w.cookie && /incorrect/i.test(w.j.error || ''), 'normal OTP refused for the test mechanic'); }
  const L = await otpLogin(TM, OTP);
  ok(L.send.kind === 'otp' && L.send.signup === false && L.cookie, 'test mechanic: OTP asked (no signup) and logged in with the fixed OTP');
  const me = (await call('/api/me', null, L.cookie)).j.user || {};
  ok(me.kind === 'mechanic' && me.id === TM && me.name === 'Test Mechanic', 'logged in as the mechanic');
  const L2 = await otpLogin(TM, OTP); ok(!!L2.cookie, 'the same OTP works again (it stays the same)');
  // the garages list: customers don't get the test garage, staff and the store review login do
  const C = (await otpLogin(CUST, '123456')).cookie, RV = (await otpLogin(REV, REV_OTP)).cookie;
  const gl = async ck => ((await call('/api/garages', null, ck)).j.list || []).map(g => g.code);
  const gc = await gl(C), ga = await gl(A), gr = await gl(RV);
  ok(C && gc.includes('BP-MECH-2007') && !gc.includes(t.code), 'customer: Raju Garage listed, the test garage not');
  ok(ga.includes(t.code) && gr.includes(t.code), 'Admin and the review login: the test garage listed');
  // the phone screens: Mechanic onboarding (Admin)
  b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage();
  await pg.goto(BASE + '/app.html', { waitUntil: 'load' });
  await pg.evaluate(async a => { await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: a, password: 'Test@1234' }) }); }, ADMIN);
  await pg.goto(BASE + '/app.html', { waitUntil: 'load' }); await pg.waitForFunction(() => typeof S !== 'undefined' && S.user && S.stack && S.stack.length && Array.isArray(DB.monb), null, { timeout: 15000 });
  await pg.waitForSelector('#bpOpen', { state: 'detached', timeout: 8000 }).catch(() => {});
  await pg.evaluate(() => go('monb')); await pg.waitForTimeout(500);
  const scr = () => pg.evaluate(() => [...document.querySelectorAll('#vp .screen')].pop().innerText);
  const s1 = await scr();
  ok(/Test Mechanic/.test(s1) && /Test login/.test(s1) && /Bike Pharma Test Garage/.test(s1), 'list: the test row with a "Test login" tag');
  ok(await pg.evaluate(() => moToday() === 0 && moRows().filter(moCounted).length === 0), 'counts leave the test mechanic out (Today 0, Total 0)');
  await pg.evaluate(id => go('monbdone', { id }), r.id); await pg.waitForTimeout(400);
  const s2 = await scr();
  ok(s2.includes(OTP) && /90000 00002/.test(s2) && /No SMS goes out/.test(s2) && /BP-MECH-2008/.test(s2), 'detail: number, code and the fixed OTP for the Admin');
  // the mechanic's own app opens
  const ctx2 = await b.newContext({ viewport: { width: 390, height: 844 } }); const p2 = await ctx2.newPage();
  await p2.goto(BASE + '/app.html', { waitUntil: 'load' });
  await p2.evaluate(async ([id, otp]) => { await fetch('/api/otp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }); await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, otp }) }); }, [TM, OTP]);
  await p2.goto(BASE + '/app.html', { waitUntil: 'load' }); await p2.waitForFunction(() => typeof S !== 'undefined' && S.user && S.stack && S.stack.length, null, { timeout: 15000 });
  ok(await p2.evaluate(() => S.user.role === 'mechanic' && /Test Garage|Test Mechanic/.test(document.body.innerText)), 'the test mechanic’s app opens on the mechanic home');
  await ctx.close(); await ctx2.close();
  // ---- restart: the same mechanic, row and OTP
  await stop(); await start();
  const A2 = await login(ADMIN), S2 = await sync(A2), rows2 = (S2.monb || []).filter(x => x.test === 1);
  ok(rows2.length === 1 && rows2[0].otp === OTP && (S2.accounts || {})[TM].code === t.code && (S2.monb || []).length === 1, 'restart: same row, code and OTP, nothing new');
  ok(!!(await otpLogin(TM, OTP)).cookie, '...and the OTP still logs in');
  // ---- the Admin deletes it: not made again, the fixed OTP stops
  await stop(); editStore(a => { delete a[TM]; }); await start();
  const S3 = await sync(await login(ADMIN));
  ok(!(S3.accounts || {})[TM] && !Object.values(S3.accounts || {}).some(x => x && x.test === 1), 'deleted by the Admin: not made again');
  if (OTP !== '123456') ok(!(await otpLogin(TM, OTP)).cookie, '...and the old test OTP no longer logs in');
  // ---- 9000000002 is a real customer: untouched, the test mechanic takes 9000000003
  await stop(); await fresh(a => { a[TM] = { role: 'customer', name: 'Real Person', label: 'Customer', status: 'active', joined: '02 Nov 2026' }; }); await start();
  const S4 = await sync(await login(ADMIN)), a4 = S4.accounts || {};
  ok(a4[TM].role === 'customer' && a4[TM].name === 'Real Person' && !a4[TM].test, 'a real login on 9000000002 is not touched');
  ok(a4['9000000003'] && a4['9000000003'].test === 1 && a4['9000000003'].role === 'mechanic', '...the test mechanic is made on 9000000003');
  const o4 = ((S4.monb || []).find(x => x.test === 1) || {}).otp;
  ok((await call('/api/otp', { id: TM })).j.kind === 'otp' && !(await call('/api/login', { id: TM, otp: o4 })).cookie || o4 === '123456', '...the real customer never gets the test OTP');
  // ---- TEST_MECH_PHONE=off: none
  await stop(); await fresh(); await start({ TEST_MECH_PHONE: 'off' });
  const S5 = await sync(await login(ADMIN));
  ok(!Object.values(S5.accounts || {}).some(x => x && x.test === 1) && !(S5.monb || []).length, 'TEST_MECH_PHONE=off: no test mechanic');
  // ---- TEST_MECH_PHONE=9000000077: that number
  await stop(); await fresh(); await start({ TEST_MECH_PHONE: '9000000077' });
  const S6 = await sync(await login(ADMIN));
  ok(((S6.accounts || {})['9000000077'] || {}).test === 1 && !(S6.accounts || {})[TM], 'TEST_MECH_PHONE=9000000077: made on that number');
} catch (e) { ok(false, 'crashed: ' + (e && e.stack || e)); }
finally { if (b) await b.close(); await stop(); }
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
