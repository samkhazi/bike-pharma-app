// 28b (Sam 2026-12-06 "permanently block"): block.sh blocks logins for good. A blocked number gets "This user is blocked." at the
// number box and at login (website and Play Store app use the same server), its open sessions stop at once, a number with no login cannot sign
// up, Admin's Active switch cannot undo it, an Admin cannot be blocked, and block.sh --undo takes it off.
// usage: node tools/test_block28b.mjs   (own server on 3052 with a fresh database)
import fs from 'node:fs'; import { spawn, spawnSync } from 'node:child_process';
import { openStore } from '../lib/store.mjs';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PORT = 3052, BASE = 'http://127.0.0.1:' + PORT, T = '/tmp/claude-0/bptest-b28b', PW = 'Test@1234';
const ADMIN = 'owner28b@test.in', STAFF = '6363100003', STAFF2 = '6363100004', CUST = '9876500031', CUST2 = '9876500032', NOACC = '9876500039';
const killPort = () => spawnSync('bash', ['-c', `for pid in $(pgrep -x node); do if tr "\\0" "\\n" < /proc/$pid/environ 2>/dev/null | grep -qx "PORT=${PORT}"; then kill $pid; fi; done; sleep 0.5`]);
const wait = ms => new Promise(r => setTimeout(r, ms));
const call = async (p, b, cookie = '') => { const r = await fetch(BASE + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).join('; '), m = /bp_s=([a-f0-9]+)/.exec(sc); let j = {}; try { j = await r.json(); } catch {} return { j, status: r.status, cookie: m ? 'bp_s=' + m[1] : '' }; };
const env = { ...process.env, DATA_DIR: T + '/data' };
const node = args => spawnSync('node', ['--no-warnings', ...args], { env, encoding: 'utf8' });
const block = args => { const r = spawnSync('bash', ['block.sh', ...args], { env, encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
let srv;
killPort();
try {
  fs.rmSync(T, { recursive: true, force: true }); fs.mkdirSync(T + '/pf', { recursive: true }); fs.mkdirSync(T + '/data', { recursive: true });
  node(['admin.mjs', 'add-admin', ADMIN, 'Sam Owner', '--password', PW]);
  { const st = openStore(T + '/data'); const acc = JSON.parse(st.stateGet('accounts').json);
    const inv = (n, sid) => ({ role: 'inventory', name: n, label: 'Inventory Staff', sub: 'Staff ID ' + sid, sid, status: 'active', joined: '01 Nov 2026' });
    acc[STAFF] = inv('Test Staff A', 'BP-TST-INV-001'); acc[STAFF2] = inv('Test Staff B', 'BP-TST-INV-002');
    acc[CUST] = { role: 'customer', name: 'Test Customer', label: 'Customer', status: 'active', joined: '01 Dec 2026' };
    acc[CUST2] = { role: 'customer', name: 'Other Customer', label: 'Customer', status: 'active', joined: '01 Dec 2026' };
    st.write({ accounts: JSON.stringify(acc), staffOff: JSON.stringify([STAFF2]), audit: JSON.stringify([]) }); st.close(); }
  node(['admin.mjs', 'set-password', STAFF, '--password', PW]);
  srv = spawn('node', ['--no-warnings', 'server.mjs'], { env: { ...env, PORT: String(PORT), FILES_DIR: T + '/pf', PHOTO_AI: 'off', PUBLIC_DIR: 'public', OTP_MODE: 'fixed', TEST_MECH_PHONE: 'off', REF_CHECK_MS: '600000', BIKEIMG_PY: '/bin/false' }, stdio: 'ignore' });
  await wait(1800);

  const sLog = await call('/api/login', { id: STAFF, password: PW });
  ok(!!sLog.cookie, 'before: the staff login works with its password');
  await call('/api/otp', { id: CUST }); const cLog = await call('/api/login', { id: CUST, otp: '123456' });
  ok(!!cLog.cookie && (await call('/api/me', null, cLog.cookie)).j.user, 'before: the customer logs in with the OTP and the session works');
  ok((await call('/api/otp', { id: STAFF2 })).j.error === 'This login has been deactivated by Admin. Please contact your Admin.', 'before: an Inactive login gets the old "deactivated" message');

  const b1 = block(['BP-TST-INV-001', 'bp-tst-inv-002', CUST, NOACC]);
  ok(b1.code === 0 && /backup: .*before-block-\d{8}-\d{6}-\d+\.sqlite/.test(b1.out) && /BLOCKED: BP-TST-INV-001 Test Staff A \(Inventory Staff\); 1 open session\(s\) closed/.test(b1.out) && /BLOCKED: BP-TST-INV-002 Test Staff B/.test(b1.out) && /BLOCKED: 98\*{6}39 \(no login yet\)/.test(b1.out), 'block.sh: a database copy first, then each staff ID (any case) or number blocked, open sessions closed\n' + b1.out.trim().replace(/^/gm, '    '));
  for (const [id, n] of [[STAFF, 'staff'], [STAFF2, 'staff that was Inactive'], [CUST, 'customer'], [NOACC, 'number with no login (cannot sign up)']]) {
    const o = await call('/api/otp', { id }); ok(o.j.error === 'This user is blocked.' && !o.j.kind, 'the number box says "This user is blocked." for the ' + n); }
  ok((await call('/api/login', { id: STAFF, password: PW })).j.error === 'This user is blocked.', 'the right password: still "This user is blocked."');
  ok((await call('/api/login', { id: CUST, otp: '123456' })).j.error === 'This user is blocked.', 'an OTP login: still "This user is blocked."');
  ok(!(await call('/api/me', null, cLog.cookie)).j.user && !(await call('/api/me', null, sLog.cookie)).j.user, 'sessions that were open stop working at once');
  ok((await call('/api/otp', { id: CUST2 })).j.kind === 'otp', 'other customers log in as before');
  { const st = openStore(T + '/data'); const off = JSON.parse(st.stateGet('staffOff').json), au = JSON.parse(st.stateGet('audit').json);
    ok(off.includes(STAFF) && off.includes(STAFF2) && off.includes(CUST) && !off.includes(NOACC), 'the blocked logins show as Inactive in Admin > Users');
    ok(au.filter(x => x.a === 'Login blocked' && x.who === 'Server command').length === 4 && au.some(x => x.e === 'BP-TST-INV-001' && x.o === 'Active' && x.n === 'Blocked'), 'Admin > Audit lists each block');
    st.write({ staffOff: JSON.stringify([]) }); st.close(); }
  ok((await call('/api/login', { id: STAFF, password: PW })).j.error === 'This user is blocked.' && (await call('/api/otp', { id: STAFF })).j.error === 'This user is blocked.', 'Admin switching the login Active again does not open it (permanent)');
  const b2 = block([ADMIN]);
  ok(b2.code === 1 && /an Admin login cannot be blocked/.test(b2.out) && (await call('/api/login', { id: ADMIN, password: PW })).cookie, 'an Admin login cannot be blocked\n' + b2.out.trim().replace(/^/gm, '    '));
  const b3 = block(['BP-TST-INV-099']);
  ok(b3.code === 1 && /not a login and not a 10-digit mobile number/.test(b3.out), 'an unknown staff ID: a clear message, nothing blocked');
  const b4 = block(['--undo', CUST]);
  ok(b4.code === 0 && /UNBLOCKED: Test Customer \(Customer\)/.test(b4.out) && (await call('/api/otp', { id: CUST })).j.kind === 'otp', 'block.sh --undo takes the block off\n' + b4.out.trim().replace(/^/gm, '    '));
  const b5 = block(['BP-TST-INV-001']);
  ok(b5.code === 0 && /was already blocked/.test(b5.out), 'running it again is safe');
} catch (e) { ok(false, 'crashed: ' + (e.stack || e)); }
finally { if (srv) srv.kill(); killPort(); }
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
