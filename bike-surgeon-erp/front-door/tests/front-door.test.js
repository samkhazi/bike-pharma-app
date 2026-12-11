// Front door tests: two stand-in panels (sign-in with phone + PIN, a page and an API) behind the front door.
'use strict';
process.env.PANELS_OFF = '';   // these tests use the demo panels too
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

const seen = [];
function fakePanel(name, cookieName, loginPath) {
  const sessions = new Map();
  return http.createServer((req, res) => {
    let b = ''; req.on('data', d => { b += d; });
    req.on('end', () => {
      seen.push({ name, url: req.url, cookie: req.headers.cookie || '', host: req.headers.host });
      const tok = ((req.headers.cookie || '').match(new RegExp(cookieName + '=([^;]+)')) || [])[1];
      if (req.method === 'POST' && req.url === loginPath) {
        const { phone, pin } = JSON.parse(b || '{}');
        if (phone === '7000000099') { res.writeHead(403, { 'content-type': 'application/json' }); return res.end('{"error":"You are not the backup for the desk today. Ask Ganesh to set you as the backup."}'); }
        if (pin !== '1234') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":"Wrong phone number or PIN."}'); }
        const t = 'tok' + Math.random().toString(36).slice(2); sessions.set(t, phone);
        res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `${cookieName}=${t}; Path=/; HttpOnly` }); return res.end('{"ok":true}');
      }
      if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html', etag: '"x"' }); return res.end(`<html><body><h1>${name}</h1></body></html>`); }
      if (req.url === '/app.js') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'public, max-age=3600' }); return res.end(`// ${name}`); }
      if (req.url === '/api/state') {
        if (!sessions.has(tok)) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":"sign in"}'); }
        res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `${cookieName}=${tok}; Path=/` }); return res.end(JSON.stringify({ panel: name, phone: sessions.get(tok) }));
      }
      if (req.url === '/api/echo' && req.method === 'POST') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ panel: name, got: JSON.parse(b), who: sessions.get(tok) })); }
      if (req.url === '/api/forget') { sessions.clear(); res.writeHead(200); return res.end('{}'); }
      res.writeHead(404); res.end('{}');
    });
  });
}

let base, gate;
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
test.before(async () => {
  process.env.PORT_ADMIN = await listen(fakePanel('admin', 'bs_admin', '/api/login'));
  process.env.PORT_FLOOR = await listen(fakePanel('floor', 'bs_session', '/api/auth/login'));
  process.env.PORT_CASHIER = await listen(fakePanel('cashier', 'bs_cash', '/api/login'));
  Object.assign(process.env, { DB_FILE: ':memory:', GATE_KEY: 'test-key', GATE_OWNER_EMAIL: 'Owner@Shop.in', GATE_OWNER_PASSWORD: 'owner-pass-1', START_PIN: '1234' });
  const g = require('../server/index.js');
  gate = g.start(0);
  await new Promise(r => gate.on('listening', r));
  base = `http://127.0.0.1:${gate.address().port}`;
});
test.after(() => setTimeout(() => process.exit(0), 50));

function client() {
  let jar = '';
  const call = async (path, opt = {}) => {
    const r = await fetch(base + path, { redirect: 'manual', ...opt, headers: { ...(opt.body ? { 'content-type': 'application/json' } : {}), ...(jar ? { cookie: jar } : {}), ...(opt.headers || {}) } });
    const sc = r.headers.get('set-cookie'); if (sc) { const c = sc.split(';')[0]; jar = c.endsWith('=') ? '' : c; }
    const text = await r.text(); let body; try { body = JSON.parse(text); } catch { body = text; }
    return { status: r.status, body, headers: r.headers, setCookie: sc };
  };
  call.post = (p, b, h) => call(p, { method: 'POST', body: JSON.stringify(b), headers: h });
  call.patch = (p, b) => call(p, { method: 'PATCH', body: JSON.stringify(b) });
  return call;
}

test('without a login every page goes to the sign-in page, the API answers 401', async () => {
  const c = client();
  const r = await c('/');
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/__gate/login');
  assert.equal((await c('/api/state')).status, 401);
  const l = await c('/__gate/login');
  assert.equal(l.status, 200); assert.match(l.body, /Sign in/);
});

test('the sign-in page (shop photo in 3D): its photo, style and logo are served versioned; the photo comes back unchanged', async () => {
  const fs = require('node:fs'), path = require('node:path');
  const l = await client()('/__gate/login');
  for (const f of ['login.css', 'login.js', 'logo.svg', 'building.jpg']) assert.match(l.body, new RegExp(`/__gate/${f.replace('.', '\\.')}\\?v=[0-9a-f]{10}"`), f);
  const u = l.body.match(/\/__gate\/building\.jpg\?v=[0-9a-f]{10}/)[0];
  const r = await fetch(base + u);
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.ok(Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(path.join(__dirname, '../public/building.jpg'))));
  assert.equal((await fetch(base + '/__gate/login.css')).headers.get('content-type'), 'text/css; charset=utf-8');
});

test('owner signs in with email (any case) + password and lands in the admin panel; wrong password is refused', async () => {
  const c = client();
  assert.equal((await c.post('/__gate/login', { email: 'owner@shop.in', password: 'nope' })).status, 401);
  const r = await c.post('/__gate/login', { email: ' OWNER@shop.in ', password: 'owner-pass-1' });
  assert.equal(r.status, 200); assert.match(r.setCookie, /HttpOnly/);
  const page = await c('/__x', { headers: { accept: 'text/html' } });   // the old one-panel way still works for any other path
  const home = await c('/');                                     // '/' is the one screen with every panel in one menu
  assert.equal(home.status, 200); assert.match(home.body, /\/__gate\/shell\.js/);
  assert.match(home.headers.get('content-security-policy'), /frame-src 'self'/);
  const pa = await c('/p/admin/');
  assert.equal(pa.status, 200);
  assert.match(pa.body, /<h1>admin<\/h1>/);
  assert.match(pa.body, /\/__gate\/inshell\.js/);               // the panel inside the one screen hides its own menu
  assert.equal(pa.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(page.status, 404);
  assert.equal(pa.headers.get('etag'), null);
  assert.equal(r.headers.get('clear-site-data'), null);          // sign in keeps the browser's saved files (speed)
  assert.equal(pa.headers.get('cache-control'), 'no-store');     // a page itself is never kept
  assert.match(pa.body, /\/__gate\/inshell\.js\?v=[0-9a-f]{10}/);   // gate files are versioned
  const st = await c('/api/state');
  assert.deepEqual(st.body, { panel: 'admin', phone: '9820000111' });
  assert.equal(st.setCookie, null);                              // the panel's own cookie never reaches the browser
  assert.equal((await c('/app.js')).headers.get('cache-control'), 'no-cache');
  const last = seen.filter(x => x.name === 'admin').pop();
  assert.doesNotMatch(last.cookie, /bs_gate/);                   // and the front door's cookie never reaches the panel
});

test('owner switches panel; the floor panel signs in on its own path; a login cannot open a panel it does not have', async () => {
  const c = client();
  await c.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' });
  const me = await c('/__gate/me');
  assert.equal(me.body.owner, true); assert.equal(me.body.panels.length, 11);
  assert.equal((await c.post('/__gate/switch', { portal: 'floor' })).status, 200);
  assert.deepEqual((await c('/api/state')).body, { panel: 'floor', phone: '9820000111' });
  assert.match((await c('/', { headers: { 'sec-fetch-dest': 'iframe' } })).headers.get('location'), /^\/p\/floor\/$/);
  assert.equal((await c.post('/__gate/switch', { portal: 'nope' })).status, 403);
});

test('owner adds a login for Misba (cashier only); she lands in the cashier and cannot see logins or switch', async () => {
  const o = client();
  await o.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' });
  const list = await o('/__gate/api/logins');
  assert.equal(list.body.portals.length, 11);
  assert.equal((await o.post('/__gate/api/logins', { name: 'Misba', email: 'misba@shop.in', password: 'short', panels: [{ portal: 'cashier', phone: '98111 20456' }] })).status, 400);
  assert.equal((await o.post('/__gate/api/logins', { name: 'Misba', email: 'misba@shop.in', password: 'misba-pass-1', panels: [{ portal: 'cashier', phone: '9811120456', pin: '12a4' }] })).status, 400);
  const add = await o.post('/__gate/api/logins', { name: 'Misba', email: 'misba@shop.in', password: 'misba-pass-1', panels: [{ portal: 'cashier', phone: '98111 20456' }] });
  assert.equal(add.status, 200, JSON.stringify(add.body));
  assert.equal((await o.post('/__gate/api/logins', { name: 'X', email: 'MISBA@shop.in', password: 'misba-pass-1', panels: [{ portal: 'cashier', phone: '9811120456' }] })).status, 409);
  const m = client();
  await m.post('/__gate/login', { email: 'misba@shop.in', password: 'misba-pass-1' });
  assert.deepEqual((await m('/api/state')).body, { panel: 'cashier', phone: '9811120456' });
  assert.equal((await m('/__gate/api/logins')).status, 403);
  assert.equal((await m.post('/__gate/switch', { portal: 'admin' })).status, 403);
  const me = await m('/__gate/me'); assert.equal(me.body.owner, false); assert.equal(me.body.panels.length, 1);
  // a write goes through with its body
  assert.deepEqual((await m.post('/api/echo', { a: 1 })).body, { panel: 'cashier', got: { a: 1 }, who: '9811120456' });
});

test('a panel PIN that is wrong shows a clear message; the owner fixes it and it works', async () => {
  const o = client();
  await o.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' });
  const add = await o.post('/__gate/api/logins', { name: 'Sultan', email: 'sultan@shop.in', password: 'sultan-pass', panels: [{ portal: 'floor', phone: '9876543212', pin: '9999' }] });
  assert.equal(add.status, 200);
  const s = client();
  await s.post('/__gate/login', { email: 'sultan@shop.in', password: 'sultan-pass' });
  const bad = await s('/api/state');
  assert.equal(bad.status, 503); assert.match(bad.body.error, /Could not sign in to Service floor.*Wrong phone number or PIN/);
  const page = await s('/p/floor/', { headers: { accept: 'text/html' } });
  assert.equal(page.status, 503); assert.match(page.body, /did not open/);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'self'/);   // shown inside the one screen
  const id = (await o('/__gate/api/logins')).body.logins.find(l => l.email === 'sultan@shop.in').id;
  assert.equal((await o.patch(`/__gate/api/logins/${id}`, { panels: [{ portal: 'floor', phone: '9876543212', pin: '1234' }] })).status, 200);
  assert.deepEqual((await s('/api/state')).body, { panel: 'floor', phone: '9876543212' });
  // changing only the name keeps the PIN
  assert.equal((await o.patch(`/__gate/api/logins/${id}`, { name: 'Sultan Y', panels: [{ portal: 'floor', phone: '9876543212', pin: '' }] })).status, 200);
  assert.deepEqual((await s('/api/state')).body, { panel: 'floor', phone: '9876543212' });
});

test('a staff login by mobile number: any way of typing the number; one number = one login; a panel rule shows its own message', async () => {
  const o = client();
  await o.post('/__gate/login', { login: 'owner@shop.in', password: 'owner-pass-1' });
  assert.equal((await o.post('/__gate/api/logins', { name: 'R', phone: '12345', password: 'radhika-pass-1', panels: [{ portal: 'cashier', phone: '7000000070' }] })).status, 400);
  assert.equal((await o.post('/__gate/api/logins', { name: 'Radhika', phone: '+91 70000 00070', password: 'radhika-pass-1', panels: [{ portal: 'cashier', phone: '7000000070' }] })).status, 200);
  assert.equal((await o.post('/__gate/api/logins', { name: 'X', phone: '7000000070', password: 'x-pass-1234', panels: [{ portal: 'cashier', phone: '7000000070' }] })).status, 409);
  for (const typed of ['7000000070', '+91 70000-00070', '070000 00070']) {
    const r = client();
    assert.equal((await r.post('/__gate/login', { login: typed, password: 'radhika-pass-1' })).status, 200, typed);
    assert.equal((await r('/__gate/me')).body.name, 'Radhika');
    assert.deepEqual((await r('/p/cashier/api/state')).body, { panel: 'cashier', phone: '7000000070' });
  }
  assert.equal((await client().post('/__gate/login', { login: '7000000070', password: 'wrong-pass-1' })).status, 401);
  assert.equal((await client().post('/__gate/login', { login: '700000007', password: 'radhika-pass-1' })).status, 401);
  // the desk backup on a day Ganesh has not set them: the panel's own words, no "fix the PIN" hint
  assert.equal((await o.post('/__gate/api/logins', { name: 'Shoukat', phone: '7000000017', password: 'shoukat-pass-1', panels: [{ portal: 'cashier', phone: '7000000099' }] })).status, 200);
  const k = client(); await k.post('/__gate/login', { login: '7000000017', password: 'shoukat-pass-1' });
  const bad = await k('/p/cashier/api/state');
  assert.equal(bad.status, 503);
  assert.equal(bad.body.error, 'Could not sign in to Cashier: You are not the backup for the desk today. Ask Ganesh to set you as the backup.');
});

test('the panel forgetting its session: a read signs in again by itself', async () => {
  const c = client();
  await c.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' });
  await c.post('/__gate/switch', { portal: 'cashier' });
  assert.equal((await c('/api/state')).status, 200);
  await c('/api/forget');
  assert.deepEqual((await c('/api/state')).body, { panel: 'cashier', phone: '9820000111' });
});

test("the panel's own sign-out signs out of the front door; a switched-off login cannot sign in", async () => {
  const c = client();
  await c.post('/__gate/login', { email: 'misba@shop.in', password: 'misba-pass-1' });
  assert.equal((await c.post('/api/logout', {})).status, 200);
  assert.equal((await c('/api/state')).status, 401);
  const o = client();
  await o.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' });
  const id = (await o('/__gate/api/logins')).body.logins.find(l => l.email === 'misba@shop.in').id;
  const own = (await o('/__gate/api/logins')).body.logins.find(l => l.owner).id;
  assert.equal((await o.patch(`/__gate/api/logins/${own}`, { active: false })).status, 400);
  assert.equal((await o.patch(`/__gate/api/logins/${id}`, { active: false })).status, 200);
  assert.equal((await c.post('/__gate/login', { email: 'misba@shop.in', password: 'misba-pass-1' })).status, 401);
});

test('cross-site posts are refused; 5 wrong passwords lock the email for 10 minutes', async () => {
  const c = client();
  assert.equal((await c.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' }, { origin: 'https://evil.example' })).status, 403);
  for (let i = 0; i < 5; i++) await c.post('/__gate/login', { email: 'sultan@shop.in', password: 'wrong' });
  const r = await c.post('/__gate/login', { email: 'sultan@shop.in', password: 'sultan-pass' });
  assert.equal(r.status, 429); assert.match(r.body.error, /Try again in 10 minutes, or ask the owner to set a new password in Logins/);
  // the owner sees the lock in Logins; a new password opens it at once (the old lock is not kept)
  const o = client();
  await o.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' });
  const l = (await o('/__gate/api/logins')).body.logins.find(x => x.email === 'sultan@shop.in');
  assert.equal(l.locked, 10);
  assert.equal((await o('/__gate/api/logins')).body.logins.find(x => x.owner).locked, 0);
  assert.equal((await o.patch(`/__gate/api/logins/${l.id}`, { password: 'sultan-new-1' })).status, 200);
  assert.equal((await o('/__gate/api/logins')).body.logins.find(x => x.id === l.id).locked, 0);
  assert.equal((await client().post('/__gate/login', { email: 'sultan@shop.in', password: 'sultan-pass' })).status, 401);
  // a space copied at the end of the password still signs in; a space inside does not
  assert.equal((await client().post('/__gate/login', { email: 'sultan@shop.in', password: 'sultan-new-1 ' })).status, 200);
  assert.equal((await client().post('/__gate/login', { email: 'sultan@shop.in', password: 'sultan new-1' })).status, 401);
  assert.equal((await client().post('/__gate/login', { email: ' Sultan@Shop.in ', password: 'sultan-new-1' })).status, 200);
});

test('own password change', async () => {
  const c = client();
  await c.post('/__gate/login', { email: 'owner@shop.in', password: 'owner-pass-1' });
  assert.equal((await c.post('/__gate/password', { old: 'bad', password: 'new-owner-pass' })).status, 400);
  assert.equal((await c.post('/__gate/password', { old: 'owner-pass-1', password: 'new-owner-pass' })).status, 200);
  assert.equal((await client().post('/__gate/login', { email: 'owner@shop.in', password: 'new-owner-pass' })).status, 200);
});

test('one screen: every panel at /p/<key>/, its /api calls kept to it by path, header or page; others refused', async () => {
  const c = client();
  await c.post('/__gate/login', { email: 'owner@shop.in', password: 'new-owner-pass' });
  assert.deepEqual((await c('/p/floor/api/state')).body, { panel: 'floor', phone: '9820000111' });
  assert.deepEqual((await c('/api/state', { headers: { 'x-gate-p': 'cashier' } })).body, { panel: 'cashier', phone: '9820000111' });
  assert.deepEqual((await c('/api/state', { headers: { referer: base + '/p/floor/#today' } })).body, { panel: 'floor', phone: '9820000111' });
  assert.deepEqual((await c('/api/state')).body.panel, 'admin');                       // nothing said: the session's panel
  assert.equal((await c('/', { headers: { 'sec-fetch-dest': 'iframe', referer: base + '/p/cashier/' } })).headers.get('location'), '/p/cashier/');
  assert.equal((await c.post('/__gate/api/logins', { name: 'Ravi', email: 'ravi@shop.in', password: 'ravi-pass-1', panels: [{ portal: 'floor', phone: '9876543212' }] })).status, 200);
  const s = client();
  await s.post('/__gate/login', { email: 'ravi@shop.in', password: 'ravi-pass-1' });
  assert.deepEqual((await s('/p/floor/api/state')).body, { panel: 'floor', phone: '9876543212' });
  assert.equal((await s('/p/admin/api/state')).status, 403);
  assert.equal((await s('/api/state', { headers: { referer: base + '/p/admin/' } })).status, 403);
  const n = client();
  const out = await n('/p/floor/', { headers: { 'sec-fetch-dest': 'iframe' } });
  assert.equal(out.status, 200); assert.match(out.body, /out\.js/);                    // signed out inside a frame: whole screen to sign in
  for (const f of ['shell.js', 'shell.css', 'inshell.js', 'inshell.css', 'out.js']) assert.equal((await n('/__gate/' + f)).status, 200, f);
});

test('30 Nov: Vehicle number and Catalogue only for the logins that have them (owners always); a part-panel heading in the menu', async () => {
  const D = require('../server/index.js')._db();
  const o = client(); assert.equal((await o.post('/__gate/login', { email: 'owner@shop.in', password: 'new-owner-pass' })).status, 200);   // (the password test above changed it)
  process.env.BP_CAT_KEY = 'k'.repeat(40);   // the Catalogue switched on
  try {
    const om = (await o('/__gate/me')).body;
    assert.equal(om.gaadi, true); assert.equal(om.cat, true);
    // a login made in Logins without the ticks: neither page, but the panels' vehicle reads keep working
    assert.equal((await o.post('/__gate/api/logins', { name: 'Nasreen', phone: '7000000031', password: 'nasreen-pass-1', panels: [{ portal: 'cashier', phone: '7000000031' }] })).status, 200);
    const n = client(); assert.equal((await n.post('/__gate/login', { login: '7000000031', password: 'nasreen-pass-1' })).status, 200);
    let me = (await n('/__gate/me')).body;
    assert.equal(me.gaadi, false); assert.equal(me.cat, false);
    const page = await n('/__gate/gaadi', { headers: { accept: 'text/html' } });
    assert.equal(page.status, 403); assert.match(page.body, /The Vehicle number page is not on for your login/);
    assert.equal((await n('/__gate/cat-open')).status, 403);
    assert.notEqual((await n('/__gate/api/vehicle?no=KA17HC3942')).status, 403);
    let row = (await o('/__gate/api/logins')).body.logins.find(l => l.name === 'Nasreen');
    assert.deepEqual(row.tools, []);
    // the owner ticks Vehicle number: that page only
    assert.equal((await o.patch(`/__gate/api/logins/${row.id}`, { tools: ['gaadi'] })).status, 200);
    me = (await n('/__gate/me')).body;
    assert.equal(me.gaadi, true); assert.equal(me.cat, false);
    assert.equal((await n('/__gate/gaadi', { headers: { accept: 'text/html' } })).status, 200);
    assert.equal((await n('/__gate/cat-open')).status, 403);
    // both, then none again: Find Part is Bike Surgeon's own page (Sam 1 Dec 23:18 IST), and it stops for that login
    assert.equal((await o.patch(`/__gate/api/logins/${row.id}`, { tools: ['cat', 'gaadi', 'x'] })).status, 200);
    row = (await o('/__gate/api/logins')).body.logins.find(l => l.name === 'Nasreen');
    assert.deepEqual(row.tools, ['gaadi', 'cat']);
    assert.equal((await n('/__gate/cat-open')).body.url, '/__gate/fp');
    const fpPage = await n('/__gate/fp', { headers: { accept: 'text/html' } });
    assert.equal(fpPage.status, 200); assert.match(fpPage.headers.get('content-security-policy'), /frame-ancestors 'self'/); assert.match(fpPage.body, /\/__gate\/fp\.js\?v=[0-9a-f]{10}"/);
    assert.doesNotMatch(fpPage.body, /Bike Pharma|SERVICE PARTS/i);
    assert.equal((await n('/__gate/fp?jc=4576', { headers: { accept: 'text/html' } })).status, 403);   // a job card's: the floor's people
    assert.equal((await o.patch(`/__gate/api/logins/${row.id}`, { tools: [] })).status, 200);
    require('../server/findpart.js')._.ACC.clear();   // (its answer is kept a minute)
    assert.equal((await n('/__gate/cat-open')).status, 403);
    assert.equal((await n('/__gate/fp', { headers: { accept: 'text/html' } })).status, 403);
    // a change that does not send the ticks keeps them
    assert.equal((await o.patch(`/__gate/api/logins/${row.id}`, { name: 'Nasreen B' })).status, 200);
    assert.deepEqual((await o('/__gate/api/logins')).body.logins.find(l => l.id === row.id).tools, []);
    // a login from before this update (tools empty in the database = NULL): both, as before
    D.prepare('UPDATE logins SET tools = NULL WHERE id = ?').run(row.id);
    me = (await n('/__gate/me')).body;
    assert.equal(me.gaadi, true); assert.equal(me.cat, true);
    // the heading of a panel the person sees only a part of (name-wise logins: the Admin panel's bill desk = Bills)
    D.prepare('INSERT INTO people (portal, phone, name, sample, label) VALUES (?,?,?,?,?)').run('cashier', '7000000031', 'Nasreen', '', 'Bills');
    me = (await n('/__gate/me')).body;
    assert.deepEqual(me.panels.map(p => [p.key, p.label]), [['cashier', 'Bills']]);
    assert.equal((await o('/__gate/api/logins')).body.logins.find(l => l.id === row.id).panels[0].label, 'Bills');
    assert.equal(om.panels.find(p => p.key === 'admin').label, '');
  } finally { delete process.env.BP_CAT_KEY; }
});


test('30 Nov: /attendance goes to the attendance app (no ERP sign-in), with the visitor address and the key, never the gate cookie', async () => {
  const got = [];
  const app = http.createServer((req, res) => {
    let b = ''; req.on('data', d => { b += d; });
    req.on('end', () => {
      got.push({ method: req.method, url: req.url, h: req.headers, body: b });
      if (req.url === '/attendance/me') { res.writeHead(301, { location: 'https://billing.test/attendance/me/' }); return res.end(); }
      if (req.url.startsWith('/attendance/models/')) { res.writeHead(200, { 'content-type': 'application/octet-stream', 'cache-control': 'max-age=315360000', expires: 'Thu, 31 Dec 2037 23:55:55 GMT' }); return res.end('weights'); }
      if (req.url === '/attendance/kiosk.js?v=3') { res.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'max-age=315360000', expires: 'Thu, 31 Dec 2037 23:55:55 GMT', 'access-control-allow-origin': '*' }); return res.end('//k'); }
      res.writeHead(200, { 'content-type': req.url.includes('/api/') ? 'application/json' : 'text/html', 'set-cookie': 'bs_admin=s1; path=/attendance/; secure; HttpOnly; SameSite=Lax' });
      res.end(req.url.includes('/api/') ? JSON.stringify({ ok: true, echo: b }) : '<html>Bike Surgeon Attendance</html>');
    });
  });
  const port = await listen(app);
  const key = 'a'.repeat(40);
  const nokey = await fetch(base + '/attendance/', { redirect: 'manual' });
  assert.equal(nokey.status, 404);   // not on until the server update made the key
  // the Android app's link file: open to everyone (Chrome reads it), names the app and its key
  const al = await fetch(base + '/.well-known/assetlinks.json', { redirect: 'manual' });
  assert.equal(al.status, 200); assert.match(al.headers.get('content-type'), /application\/json/);
  const alj = await al.json();
  assert.equal(alj[0].target.package_name, 'com.bikesurgeon.attendance'); assert.match(alj[0].target.sha256_cert_fingerprints[0], /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  assert.deepEqual(alj[0].relation, ['delegate_permission/common.handle_all_urls']);
  Object.assign(process.env, { ATT_UP: `http://127.0.0.1:${port}`, ATT_SITE: 'billing.test', ATT_PROXY_KEY: key });
  try {
    let r = await fetch(base + '/attendance?x=1', { redirect: 'manual' });
    assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/attendance/?x=1');
    // the shop screen: no ERP login needed; the gate cookie and any made-up address headers stay here
    r = await fetch(base + '/attendance/', { redirect: 'manual', headers: { cookie: 'bs_gate=secret-token; bs_admin=s0', 'x-real-ip': '203.0.113.9', 'x-bs-client-ip': '1.2.3.4', 'x-bs-proxy': 'fake', 'cf-connecting-ip': '5.6.7.8' } });
    assert.equal(r.status, 200); assert.match(await r.text(), /Bike Surgeon Attendance/);
    let g = got.at(-1);
    assert.equal(g.url, '/attendance/'); assert.equal(g.h.host, 'billing.test');
    assert.equal(g.h.cookie, 'bs_admin=s0'); assert.equal(g.h['x-bs-proxy'], key);
    assert.equal(g.h['x-bs-client-ip'], '203.0.113.9'); assert.equal(g.h['cf-connecting-ip'], undefined); assert.equal(g.h['x-real-ip'], undefined);
    assert.match(r.headers.get('set-cookie'), /^bs_admin=s1; path=\/attendance\//);
    assert.equal(r.headers.get('cache-control'), 'no-cache'); assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    // without nginx's address header: the socket itself
    await fetch(base + '/attendance/', { headers: { 'x-forwarded-for': '9.9.9.9, 198.51.100.4' } });
    assert.equal(got.at(-1).h['x-bs-client-ip'], '198.51.100.4');
    // a post with its body, the app's redirect kept on this link
    r = await fetch(base + '/attendance/api/admin.php?a=login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app': 'bs-att' }, body: '{"u":"owner"}' });
    assert.deepEqual(await r.json(), { ok: true, echo: '{"u":"owner"}' });
    assert.equal(got.at(-1).h['x-app'], 'bs-att');
    r = await fetch(base + '/attendance/me', { redirect: 'manual' });
    assert.equal(r.status, 301); assert.equal(r.headers.get('location'), '/attendance/me/');
    // code is asked again each time, the face models are kept
    r = await fetch(base + '/attendance/kiosk.js?v=3');
    assert.equal(r.headers.get('cache-control'), 'no-cache'); assert.equal(r.headers.get('expires'), null); assert.equal(r.headers.get('access-control-allow-origin'), null);
    r = await fetch(base + '/attendance/models/face_recognition_model-shard1');
    assert.equal(r.headers.get('cache-control'), 'max-age=315360000'); assert.equal(await r.text(), 'weights');
    // never outside the app's folder; only the usual methods
    const n0 = got.length;
    for (const p of ['/attendance/..%2f..%2findex.php', '/attendance/lib%5c..%5c..%5cindex.php', '/attendance/%252e%252e/x']) assert.equal((await fetch(base + p, { redirect: 'manual' })).status, 404, p);
    assert.notEqual((await fetch(base + '/attendance/../index.php', { redirect: 'manual' })).status, 200);
    assert.equal((await fetch(base + '/attendance/api/admin.php', { method: 'PUT' })).status, 405);
    assert.equal(got.length, n0);
    // the app not answering: a clear message
    app.close(); app.closeAllConnections();
    r = await fetch(base + '/attendance/api/kiosk.php?a=list');
    assert.equal(r.status, 503); assert.match((await r.json()).error, /attendance is not answering/);
  } finally { for (const k of ['ATT_UP', 'ATT_SITE', 'ATT_PROXY_KEY']) delete process.env[k]; }
});

test('1 Dec: staff sign-in inside the customer app: a one-time ticket, the cookie set in the app, signing out goes back to the app', async () => {
  const A = { origin: 'https://localhost', 'content-type': 'application/json' };
  const post = (b, h = A) => fetch(base + '/__gate/app-login', { method: 'POST', headers: h, body: JSON.stringify(b) });
  // the phone's own check before the post
  let r = await fetch(base + '/__gate/app-login', { method: 'OPTIONS', headers: { origin: 'https://localhost', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), 'https://localhost'); assert.match(r.headers.get('access-control-allow-headers'), /content-type/);
  // only the app's own address: no sign-in from other sites, nothing for them to read
  r = await post({ login: 'sultan@shop.in', password: 'sultan-new-1' }, { ...A, origin: 'https://evil.example' });
  assert.equal(r.status, 403); assert.equal(r.headers.get('access-control-allow-origin'), null);
  assert.equal((await post({ login: 'sultan@shop.in', password: 'sultan-new-1' }, { 'content-type': 'application/json' })).status, 403);
  // a wrong password: the app reads the same message as the sign-in page
  r = await post({ login: 'Sultan@Shop.in', password: 'nope' });
  assert.equal(r.status, 401); assert.equal(r.headers.get('access-control-allow-origin'), 'https://localhost');
  assert.match((await r.json()).error, /Wrong mobile number, email or password/);
  // right: a ticket and no cookie yet (the app's own page cannot keep the front door's cookie)
  r = await post({ login: ' Sultan@Shop.in ', password: 'sultan-new-1' });
  assert.equal(r.status, 200); assert.equal(r.headers.get('set-cookie'), null);
  const { open } = await r.json(); assert.match(open, /^\/__gate\/app-in\?t=[\w-]{32}$/);
  // the app opens the ticket in its own screen: the cookie and the app's address, then the one screen
  r = await fetch(base + open, { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/');
  const sc = r.headers.getSetCookie(); assert.equal(sc.length, 2);
  assert.match(sc[0], /^bs_gate=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1209600$/);
  assert.equal(sc[1], 'bs_app=https%3A%2F%2Flocalhost; Path=/; HttpOnly; SameSite=Lax; Max-Age=34560000');
  const jar = sc.map(c => c.split(';')[0]).join('; ');
  const me = await fetch(base + '/__gate/me', { headers: { cookie: jar } });
  assert.equal(me.status, 200); assert.equal((await me.json()).email, 'sultan@shop.in');
  r = await fetch(base + '/', { redirect: 'manual', headers: { cookie: jar } });
  assert.equal(r.status, 200); assert.match(await r.text(), /id="frames"/);
  // a ticket works once
  r = await fetch(base + open, { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/__gate/login');
  // signed in, the sign-in page opens the one screen; signed out inside the app, it goes back to the app's start
  r = await fetch(base + '/__gate/login', { redirect: 'manual', headers: { cookie: jar } });
  assert.equal(r.headers.get('location'), '/');
  assert.equal((await fetch(base + '/__gate/logout', { method: 'POST', headers: { cookie: jar } })).status, 200);
  r = await fetch(base + '/__gate/login', { redirect: 'manual', headers: { cookie: jar } });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), 'https://localhost/?staff=out');
  // a browser (no bs_app, or a made-up one) still gets the sign-in page
  for (const c of ['', 'bs_app=https%3A%2F%2Fevil.example', 'bs_app=%E0%A4%A']) {
    r = await fetch(base + '/__gate/login', { redirect: 'manual', headers: c ? { cookie: c } : {} });
    assert.equal(r.status, 200, c); assert.match(await r.text(), /Mobile number or email/);
  }
  // the 5-try lock counts the app's tries too
  for (let i = 0; i < 5; i++) await post({ login: 'owner@shop.in', password: 'bad' });
  r = await post({ login: 'owner@shop.in', password: 'new-owner-pass' });
  assert.equal(r.status, 429); assert.match((await r.json()).error, /Try again in 10 minutes/);
});

test('2 Dec: the app opened again after the phone lost the cookie: its key gives the same login back; signing out ends the key', async () => {
  const D = require('../server/index.js')._db();
  const A = { origin: 'https://localhost', 'content-type': 'application/json' };
  const login = () => fetch(base + '/__gate/app-login', { method: 'POST', headers: A, body: JSON.stringify({ login: 'sultan@shop.in', password: 'sultan-new-1' }) });
  const resume = (key, h = A) => fetch(base + '/__gate/app-resume', { method: 'POST', headers: h, body: JSON.stringify({ key }) });
  const jarOf = r => r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  let r = await login(); assert.equal(r.status, 200);
  const { open, key } = await r.json(); assert.match(key, /^[\w-]{43}$/);
  assert.ok(D.prepare('SELECT COUNT(*) n FROM app_keys').get().n > 0); assert.ok(!D.prepare('SELECT COUNT(*) n FROM app_keys WHERE key = ?').get(key).n);   // kept as its hash only
  r = await fetch(base + open, { redirect: 'manual' }); const jar1 = jarOf(r);
  // the phone's own check before the post, and only the app's address
  r = await fetch(base + '/__gate/app-resume', { method: 'OPTIONS', headers: { origin: 'https://localhost', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), 'https://localhost');
  assert.equal((await resume(key, { ...A, origin: 'https://evil.example' })).status, 403);
  // a made-up key or none: sign in again
  for (const k of ['', 'x'.repeat(43), key.slice(1), 12]) { r = await resume(k); assert.equal(r.status, 401, String(k)); assert.match((await r.json()).error, /sign in again/); }
  // the cookie lost (no cookie at all): the key gives a ticket, the ticket a new cookie of the same login
  r = await resume(key); assert.equal(r.status, 200); assert.equal(r.headers.get('access-control-allow-origin'), 'https://localhost');
  let o = (await r.json()).open; assert.match(o, /^\/__gate\/app-in\?t=[\w-]{32}$/);
  const before = D.prepare('SELECT COUNT(*) n FROM sessions').get().n;
  r = await fetch(base + o, { redirect: 'manual' });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/');
  const sc = r.headers.getSetCookie(); assert.equal(sc.length, 2); assert.match(sc[0], /^bs_gate=[\w-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=1209600$/);
  assert.equal(D.prepare('SELECT COUNT(*) n FROM sessions').get().n, before + 1);
  const jar2 = jarOf(r); assert.notEqual(jar2, jar1);
  r = await fetch(base + '/__gate/me', { headers: { cookie: jar2 } }); assert.equal(r.status, 200); assert.equal((await r.json()).email, 'sultan@shop.in');
  // the cookie still there: the same session (no new one), only the app's address set again; a ticket works once
  o = (await (await resume(key)).json()).open;
  r = await fetch(base + o, { redirect: 'manual', headers: { cookie: jar2 } });
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/'); assert.equal(r.headers.getSetCookie().length, 1);
  assert.match(r.headers.getSetCookie()[0], /^bs_app=/);
  assert.equal(D.prepare('SELECT COUNT(*) n FROM sessions').get().n, before + 1);
  r = await fetch(base + o, { redirect: 'manual' }); assert.equal(r.headers.get('location'), '/__gate/login');
  // signing out inside the app ends the key: the next start goes to the app's login screen
  assert.equal((await fetch(base + '/__gate/logout', { method: 'POST', headers: { cookie: jar2 } })).status, 200);
  assert.equal((await resume(key)).status, 401);
  // a key not used for 60 days ends
  const { key: k2 } = await (await login()).json();
  assert.equal((await resume(k2)).status, 200);
  D.prepare('UPDATE app_keys SET expires = ? WHERE 1').run('2000-01-01T00:00:00.000Z');
  assert.equal((await resume(k2)).status, 401);
});

test("2 Dec: App database (the customer app's own database) only for the owners: /appdb opens it, staff 403, no sign-in 401, not set up 503", async () => {
  // a second owner (the first one's email is locked by the test above for 10 minutes)
  const g = require('../server/index.js'), D = g._db();
  const id = Number(D.prepare('INSERT INTO logins (name, email, pass, owner, created_at) VALUES (?,?,?,1,?)').run('Owner Two', 'owner2@shop.in', g.hashPass('owner2-pass-1'), new Date().toISOString()).lastInsertRowid);
  D.prepare('INSERT INTO panels (login_id, portal, phone, pin, pos) VALUES (?,?,?,?,0)').run(id, 'admin', '9000000002', g.seal('1234'));
  const o = client();
  assert.equal((await o.post('/__gate/login', { email: 'owner2@shop.in', password: 'owner2-pass-1' })).status, 200);
  assert.equal((await client()('/appdb')).headers.get('location'), '/__gate/appdb');
  const anon = await client()('/__gate/appdb'); assert.equal(anon.status, 302); assert.equal(anon.headers.get('location'), '/__gate/login');
  assert.equal((await client()('/__gate/api/appdb/tables')).status, 401);
  const p = await o('/__gate/appdb');
  assert.equal(p.status, 200); assert.match(p.body, /App database/); assert.match(p.body, /\/__gate\/appdb\.js\?v=[0-9a-f]{10}"/);
  assert.match(p.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  // 11 Dec: App customers (every app login by mobile number; tick bikes, delete them from that app), owners only too
  assert.equal((await client()('/appcust')).headers.get('location'), '/__gate/appcust');
  assert.equal((await client()('/__gate/appcust')).headers.get('location'), '/__gate/login');
  const ac = await o('/__gate/appcust');
  assert.equal(ac.status, 200); assert.match(ac.body, /App customers/); assert.match(ac.body, /\/__gate\/appcust\.js\?v=[0-9a-f]{10}"/);
  assert.equal((await o('/__gate/appcust.js')).status, 200);
  assert.equal((await o('/__gate/api/appdb/cust')).status, 503);
  assert.equal((await o.post('/__gate/api/appdb/cust/aaaaaaaa-0000-0000-0000-000000000001/remove', { ids: [] }, { origin: 'https://other.example' })).status, 403);
  const t = await o('/__gate/api/appdb/tables');
  assert.equal(t.status, 503); assert.match(t.body.error, /bs-erp-update\.sh/);
  assert.equal((await o.post('/__gate/api/appdb/sql', { sql: 'SELECT 1' }, { origin: 'https://other.example' })).status, 403);
  assert.equal((await o.post('/__gate/api/logins', { name: 'Rafi', email: 'rafi@shop.in', password: 'rafi-pass-12', panels: [{ portal: 'cashier', phone: '9811120999' }] })).status, 200);
  const r = client();
  await r.post('/__gate/login', { email: 'rafi@shop.in', password: 'rafi-pass-12' });
  assert.equal((await r('/__gate/me')).body.owner, false);
  assert.equal((await r('/__gate/appdb')).status, 403);
  assert.equal((await r('/__gate/api/appdb/tables')).status, 403);
  assert.equal((await r.post('/__gate/api/appdb/sql', { sql: 'SELECT 1' })).status, 403);
  assert.equal((await r('/__gate/appcust')).status, 403);
  assert.equal((await r('/__gate/api/appdb/cust')).status, 403);
  assert.equal((await r.post('/__gate/api/appdb/cust/aaaaaaaa-0000-0000-0000-000000000001/remove', { ids: [] })).status, 403);
});

test("2 Dec 22:22 IST: the website's chatbot (Find Part): the script for any page, the questions only from bikesurgeon.in, the enquiries in the ERP for the owners and the logins with its tick (8 Dec)", async () => {
  const g = require('../server/index.js'), pb = require('../server/partbot.js');
  // the catalogue's names as a customer reads them (names only go out: no part numbers, prices or pages)
  const f = pb._.friendly;
  assert.equal(f('Shoe Set, Brake'), 'Brake Shoe Set');
  assert.equal(f('Winker ASSY., R. FR.'), 'Right Front Winker');
  assert.equal(f('Plug, Spark (CPR8EA-9)'), 'Spark Plug (CPR8EA-9)');
  assert.equal(f('Element COMP., Air/C'), 'Air Filter Element');
  assert.equal(f('Brake Shoe ASSY'), 'Brake Shoe');
  assert.equal(f('Bolt, Flange, 6X12'), 'Bolt, Flange, 6X12');   // two commas: as it is
  assert.equal(f('Handle Bar, Controls', false), 'Handle Bar, Controls');   // a section's name is never turned round
  assert.equal(pb._.phoneOf('+91 98765 43210'), '9876543210'); assert.equal(pb._.phoneOf('098765 43210'), '9876543210'); assert.equal(pb._.phoneOf('5876543210'), '');
  // the script: any page may load it
  const js = await fetch(base + '/__pub/partbot.js', { headers: { origin: 'https://anything.example' } });
  assert.equal(js.status, 200); assert.match(js.headers.get('content-type'), /javascript/); assert.equal(js.headers.get('access-control-allow-origin'), '*');
  assert.match(await js.text(), /__bsPartBot/);
  const SITE = { origin: 'https://bikesurgeon.in' };
  const pub = async (path, b, h = SITE) => { const r = await fetch(base + path, b ? { method: 'POST', headers: { 'content-type': 'text/plain;charset=UTF-8', ...h }, body: JSON.stringify(b) } : { headers: h });
    return { status: r.status, body: await r.json(), allow: r.headers.get('access-control-allow-origin') }; };
  // the catalogue off: the chatbot is told (it then takes the bike and the part as a message)
  const off = await pub('/__pub/pb/brands');
  assert.equal(off.status, 200); assert.deepEqual(off.body, { on: false, brands: [] }); assert.equal(off.allow, 'https://bikesurgeon.in');
  assert.equal((await pub('/__pub/pb/brands', null, { origin: 'https://www.bikesurgeon.in' })).allow, 'https://www.bikesurgeon.in');
  assert.equal((await pub('/__pub/pb/brands', null, { origin: 'https://other.example' })).status, 403);
  const pre = await fetch(base + '/__pub/pb/enq', { method: 'OPTIONS', headers: SITE });
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('access-control-allow-origin'), 'https://bikesurgeon.in');
  // an enquiry: a valid mobile number and a part; only from the website (no other page, no robot)
  assert.equal((await pub('/__pub/pb/enq', { phone: '9876543210', parts: ['Brake Shoe Set'] }, {})).status, 403);
  assert.equal((await pub('/__pub/pb/enq', { phone: '9876543210', parts: ['Brake Shoe Set'] }, { origin: 'https://other.example' })).status, 403);
  assert.match((await pub('/__pub/pb/enq', { phone: '12345', parts: ['Brake Shoe Set'] })).body.error, /10-digit/);
  assert.match((await pub('/__pub/pb/enq', { phone: '9876543210' })).body.error, /part you need/);
  assert.deepEqual((await pub('/__pub/pb/enq', { phone: '9876543210', parts: ['x'], hp: 'robot' })).body, { ok: true, id: 0 });
  const e1 = await pub('/__pub/pb/enq', { phone: '+91 98765 43210', reg: 'ka17ab1234', vb: 'honda', vm: 'Activa 6G', bike: 'Honda Activa 6G', parts: ['Brake Shoe Set'], finds: ['Brake'], page: 'https://bikesurgeon.in/' });
  assert.equal(e1.status, 200); assert.equal(e1.body.ok, true); assert.ok(e1.body.id > 0);
  // the same number again soon (another part): the same enquiry
  assert.deepEqual((await pub('/__pub/pb/enq', { phone: '9876543210', bike: 'Honda Activa 6G', parts: ['Air Filter Element'] })).body, { ok: true, id: e1.body.id, again: true });
  assert.deepEqual((await pub('/__pub/pb/seen', { sid: 'abc', bike: 'Honda Activa 6G', q: 'Brake', how: 'typed' })).body, { ok: true });
  // the ERP: an owner sees it (the menu's count too), marks it Called with a note
  const o = client();
  assert.equal((await o.post('/__gate/login', { email: 'owner2@shop.in', password: 'owner2-pass-1' })).status, 200);
  assert.equal((await o('/__gate/me')).body.enq, 1);
  const pg = await o('/__gate/enq');
  assert.equal(pg.status, 200); assert.match(pg.body, /Website enquiries/); assert.match(pg.body, /\/__gate\/enq\.js\?v=[0-9a-f]{10}"/);
  assert.match(pg.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  const l = (await o('/__gate/api/enq?st=new')).body;
  assert.deepEqual(l.counts, { new: 1, called: 0, done: 0 });
  assert.equal(l.rows.length, 1);
  const r = l.rows[0];
  assert.equal(r.phone, '9876543210'); assert.equal(r.reg, 'KA17AB1234'); assert.equal(r.bike, 'Honda Activa 6G');
  assert.deepEqual(r.parts, ['Brake Shoe Set', 'Air Filter Element']); assert.deepEqual(r.finds, ['Brake']);
  assert.equal((await o('/__gate/api/enq?st=all&q=air filter')).body.rows.length, 1);
  assert.equal((await o('/__gate/api/enq?st=all&q=pulsar')).body.rows.length, 0);
  const c = await o.post(`/__gate/api/enq/${r.id}`, { st: 'called', staffNote: 'Coming tomorrow' });
  assert.equal(c.status, 200); assert.equal(c.body.newCount, 0); assert.equal(c.body.row.st, 'called'); assert.equal(c.body.row.staffNote, 'Coming tomorrow'); assert.equal(c.body.row.stBy, 'Owner Two');
  assert.equal((await o.post(`/__gate/api/enq/${r.id}`, { st: 'gone' })).status, 400);
  assert.equal((await o.post(`/__gate/api/enq/${r.id}`, { st: 'done' }, { origin: 'https://other.example' })).status, 403);
  const fd = (await o('/__gate/api/enq/finds')).body;
  assert.equal(fd.last[0].q, 'Brake'); assert.deepEqual(fd.top.map(x => [x.q, x.n]), [['Brake', 1]]);
  // Sam 8 Dec: a login with the Website enquiries tick sees them; one with only Find Part (or nothing) does not; no sign-in: the sign-in page
  for (const [email, tools] of [['enqyes@shop.in', ['enq']], ['enqcat@shop.in', ['cat', 'gaadi']]]) {
    assert.equal((await o.post('/__gate/api/logins', { name: email.slice(0, 6), email, password: 'enq-pass-123', tools, panels: [{ portal: 'cashier', phone: email === 'enqyes@shop.in' ? '9811120901' : '9811120902' }] })).status, 200);
  }
  const yes = client(); await yes.post('/__gate/login', { email: 'enqyes@shop.in', password: 'enq-pass-123' });
  assert.equal((await yes('/__gate/me')).body.enq, 0); assert.equal((await yes('/__gate/api/enq?st=all')).body.rows.length, 1);
  const no = client(); await no.post('/__gate/login', { email: 'enqcat@shop.in', password: 'enq-pass-123' });
  assert.equal((await no('/__gate/me')).body.enq, null);
  assert.equal((await no('/__gate/enq')).status, 403); assert.equal((await no('/__gate/api/enq')).status, 403);
  assert.equal((await no.post(`/__gate/api/enq/${r.id}`, { st: 'done' })).status, 403);
  assert.equal((await client()('/__gate/api/enq')).status, 401);
  assert.equal(g._db().prepare("SELECT count(*) n FROM audit WHERE what LIKE 'website enquiry #%'").get().n, 1);
});

test('1 Dec: Sultan has no Vehicle number and no Catalogue (his login and an older one of only his panels), once; a later tick stays', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
  const { DatabaseSync } = require('node:sqlite');
  const f = path.join(os.tmpdir(), `fd-sultan-${process.pid}.db`);
  for (const x of [f, f + '-wal', f + '-shm']) if (fs.existsSync(x)) fs.unlinkSync(x);
  const D = new DatabaseSync(f);
  D.exec(`CREATE TABLE logins (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE, pass TEXT NOT NULL,
      owner INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, person TEXT UNIQUE, tools TEXT);
    CREATE TABLE panels (login_id INTEGER NOT NULL, portal TEXT NOT NULL, phone TEXT NOT NULL, pin TEXT NOT NULL, pos INTEGER NOT NULL, PRIMARY KEY (login_id, portal));
    CREATE TABLE people (portal TEXT NOT NULL, phone TEXT NOT NULL, name TEXT NOT NULL, sample TEXT NOT NULL DEFAULT '', label TEXT NOT NULL DEFAULT '', PRIMARY KEY (portal, phone));
    INSERT INTO logins VALUES (1, 'Sultan Yattina Halli', NULL, '7000000019', 'x', 0, 1, '2026-11-26', 'sultan', 'gaadi,cat');
    INSERT INTO logins VALUES (2, 'Sultan', 'sultan@gmail.com', NULL, 'x', 0, 1, '2026-11-20', NULL, 'gaadi,cat');
    INSERT INTO logins VALUES (3, 'Ganesh', NULL, '7000000018', 'x', 0, 1, '2026-11-26', 'ganesh', 'gaadi,cat');
    INSERT INTO logins VALUES (4, 'Desk', 'desk@gmail.com', NULL, 'x', 0, 1, '2026-11-20', NULL, 'gaadi,cat');
    INSERT INTO panels VALUES (2, 'floor', '7000000019', 'p', 0), (2, 'maintainer', '7000000019', 'p', 1), (4, 'desk', '7000000018', 'p', 0), (4, 'floor', '7000000019', 'p', 1);
    INSERT INTO people (portal, phone, name) VALUES ('floor', '7000000019', 'Sultan Yattina Halli'), ('maintainer', '7000000019', 'Sultan'), ('desk', '7000000018', 'Ganesh');`);
  D.close();
  const openIt = () => {
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', `require(${JSON.stringify(path.join(__dirname, '..', 'server', 'index.js'))}).open(${JSON.stringify(f)})`], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  openIt();
  const R = new DatabaseSync(f);
  const tools = () => Object.fromEntries(R.prepare('SELECT id, tools FROM logins ORDER BY id').all().map(r => [r.id, r.tools]));
  // a login that opens other people's panels too stays; then Sam 8 Dec: no Vehicle number for staff, Website enquiries with Find Part
  assert.deepEqual(tools(), { 1: '', 2: '', 3: 'cat,enq', 4: 'cat,enq' });
  R.prepare("UPDATE logins SET tools = 'cat' WHERE id = 1").run();   // the owner ticks Catalogue for him again later
  openIt();
  assert.deepEqual(tools(), { 1: 'cat', 2: '', 3: 'cat,enq', 4: 'cat,enq' });
  R.close();
  for (const x of [f, f + '-wal', f + '-shm']) if (fs.existsSync(x)) fs.unlinkSync(x);
});

test('1 Dec 21:26 IST: Find Part on for the counters (their own and the shared Counter logins), Ganesh, Prasad and Samiulla, once; a later untick stays', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
  const { DatabaseSync } = require('node:sqlite');
  const f = path.join(os.tmpdir(), `fd-findpart-${process.pid}.db`);
  for (const x of [f, f + '-wal', f + '-shm']) if (fs.existsSync(x)) fs.unlinkSync(x);
  const D = new DatabaseSync(f);
  D.exec(`CREATE TABLE logins (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE, pass TEXT NOT NULL,
      owner INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, person TEXT UNIQUE, tools TEXT);
    CREATE TABLE panels (login_id INTEGER NOT NULL, portal TEXT NOT NULL, phone TEXT NOT NULL, pin TEXT NOT NULL, pos INTEGER NOT NULL, PRIMARY KEY (login_id, portal));
    CREATE TABLE people (portal TEXT NOT NULL, phone TEXT NOT NULL, name TEXT NOT NULL, sample TEXT NOT NULL DEFAULT '', label TEXT NOT NULL DEFAULT '', PRIMARY KEY (portal, phone));
    INSERT INTO logins VALUES (1, 'Nazneen', NULL, '7000000030', 'x', 0, 1, '2026-11-26', 'nazneen', '');
    INSERT INTO logins VALUES (2, 'Prasad', NULL, '7000000051', 'x', 0, 1, '2026-11-26', 'prasad', 'gaadi');
    INSERT INTO logins VALUES (3, 'Samiulla', NULL, '7000000099', 'x', 0, 1, '2026-11-29', 'samiulla', '');
    INSERT INTO logins VALUES (4, 'Counter 1', 'counter1@gmail.com', NULL, 'x', 0, 1, '2026-11-20', NULL, '');
    INSERT INTO logins VALUES (5, 'Ganesh', NULL, '7000000018', 'x', 0, 1, '2026-11-26', 'ganesh', NULL);
    INSERT INTO logins VALUES (6, 'Sultan Yattina Halli', NULL, '7000000019', 'x', 0, 1, '2026-11-26', 'sultan', '');
    INSERT INTO logins VALUES (7, 'Desk', 'desk@gmail.com', NULL, 'x', 0, 1, '2026-11-20', NULL, '');
    INSERT INTO logins VALUES (8, 'Saddam', 'saddam@gmail.com', NULL, 'x', 1, 1, '2026-11-20', 'saddam', '');
    INSERT INTO logins VALUES (9, 'Raghu', NULL, '7000000081', 'x', 0, 1, '2026-12-01', 'raghu', 'gaadi');
    INSERT INTO logins VALUES (10, 'Sharath', NULL, '7000000034', 'x', 0, 1, '2026-11-26', 'sharath', '');
    INSERT INTO logins VALUES (11, 'Syed Shahid', NULL, '7000000061', 'x', 0, 1, '2026-11-26', 'syed', 'gaadi');`);
  D.close();
  const openIt = () => {
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', `require(${JSON.stringify(path.join(__dirname, '..', 'server', 'index.js'))}).open(${JSON.stringify(f)})`], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  openIt();
  const R = new DatabaseSync(f);
  const tools = () => Object.fromEntries(R.prepare('SELECT id, tools FROM logins ORDER BY id').all().map(r => [r.id, r.tools]));
  // then Sam 1 Dec 23:18 IST: Prasad and Samiulla have Find Part only inside a job card's part push, not in the menu;
  // and Sam 8 Dec: no Vehicle number for any staff login (owners keep it), Website enquiries its own tick for the Find Part logins
  // and Sam 8 Dec 9:37 PM IST: Find Part for the service advisors (Sharath, Syed, Yaseen Raza)
  assert.deepEqual(tools(), { 1: 'cat,enq', 2: '', 3: '', 4: 'cat,enq', 5: 'cat,enq', 6: '', 7: '', 8: '', 9: 'cat,enq', 10: 'cat', 11: 'cat' });
  R.prepare("UPDATE logins SET tools = '' WHERE id = 1").run();   // the owner unticks Find Part for her later
  R.prepare("UPDATE logins SET tools = '' WHERE id = 10").run();   // and for an advisor
  R.prepare("UPDATE logins SET tools = 'gaadi,cat' WHERE id = 2").run();   // and gives it back to Prasad in Logins
  openIt();
  assert.deepEqual(tools(), { 1: '', 2: 'gaadi,cat', 3: '', 4: 'cat,enq', 5: 'cat,enq', 6: '', 7: '', 8: '', 9: 'cat,enq', 10: '', 11: 'cat' });
  R.close();
  for (const x of [f, f + '-wal', f + '-shm']) if (fs.existsSync(x)) fs.unlinkSync(x);
});

test('8 Dec 9:33 IST (Sam, login by login): the menu items each staff login does not see; Website enquiries its own tick', async () => {
  const g = require('../server/index.js');
  const o = client(); assert.equal((await o.post('/__gate/login', { email: 'owner2@shop.in', password: 'owner2-pass-1' })).status, 200);
  const H = {
    sultan: { floor: ['Today'], cashier: ['Today'] }, ganesh: { inventory: ['Upload vendor bill', 'Dues & payments', 'Payment calendar'] },
    sajiya: { admin: ['Settings'] }, saniya: { admin: ['Finalize job card'] }, nazneen: { admin: ['Finalize job card'] },
    sharath: { cashier: ['Today'] }, samiulla: { floor: ['Online bookings', 'Mechanics'] }, rihan: {}, '': { admin: ['Finalize job card'] },
    misba: { inventory: ['Transfers DVG ⇄ RNR'], admin: ['Transfer'] },   // Sam 8 Dec 6:13 PM IST
  };
  let n = 0;
  for (const [person, hide] of Object.entries(H)) {
    const email = `menu${++n}@shop.in`;
    const r = await o.post('/__gate/api/logins', { name: person ? person[0].toUpperCase() + person.slice(1) : 'Counter 3', email, password: 'menu-pass-123', tools: ['enq'], panels: [{ portal: 'cashier', phone: `98111209${10 + n}` }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    if (person) g._db().prepare('UPDATE logins SET person = ? WHERE email = ?').run(person, email);
    const c = client(); const li = await c.post('/__gate/login', { email, password: 'menu-pass-123' }); assert.equal(li.status, 200, (person || 'Counter 3') + ' ' + JSON.stringify(li.body));
    const me = (await c('/__gate/me')).body;
    assert.deepEqual(me.hide, hide, person || 'Counter 3');
    assert.equal(me.gaadi, false); assert.equal(typeof me.enq, 'number', 'Website enquiries on with its tick');
  }
  assert.deepEqual((await o('/__gate/me')).body.hide, {});   // the owners see everything
});

test('8 Dec: no Inventory for Prasad, once (a later tick in Logins stays); Sajiya and Misba only Website enquiries at the top', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawnSync } = require('node:child_process');
  const { DatabaseSync } = require('node:sqlite');
  const f = path.join(os.tmpdir(), `fd-menus8-${process.pid}.db`);
  for (const x of [f, f + '-wal', f + '-shm']) if (fs.existsSync(x)) fs.unlinkSync(x);
  const D = new DatabaseSync(f);
  D.exec(`CREATE TABLE logins (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE, pass TEXT NOT NULL,
      owner INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, person TEXT UNIQUE, tools TEXT);
    CREATE TABLE panels (login_id INTEGER NOT NULL, portal TEXT NOT NULL, phone TEXT NOT NULL, pin TEXT NOT NULL, pos INTEGER NOT NULL, PRIMARY KEY (login_id, portal));
    CREATE TABLE people (portal TEXT NOT NULL, phone TEXT NOT NULL, name TEXT NOT NULL, sample TEXT NOT NULL DEFAULT '', label TEXT NOT NULL DEFAULT '', PRIMARY KEY (portal, phone));
    INSERT INTO logins VALUES (1, 'Prasad', NULL, '7000000051', 'x', 0, 1, '2026-11-26', 'prasad', '');
    INSERT INTO logins VALUES (2, 'Ganesh', NULL, '7000000018', 'x', 0, 1, '2026-11-26', 'ganesh', 'gaadi,cat');
    INSERT INTO logins VALUES (3, 'Sajiya Banu', NULL, '7000000057', 'x', 0, 1, '2026-11-26', 'sajiya', 'gaadi,cat');
    INSERT INTO logins VALUES (4, 'Misba', NULL, '7000000047', 'x', 0, 1, '2026-11-26', 'misba', '');
    INSERT INTO logins VALUES (5, 'Saddam', 'saddam@gmail.com', NULL, 'x', 1, 1, '2026-11-20', 'saddam', 'gaadi,cat');
    INSERT INTO panels VALUES (1, 'maintainer', '7000000051', 'p', 0), (1, 'floor', '7000000051', 'p', 1), (1, 'inventory', '7000000051', 'p', 2), (2, 'admin', '7000000018', 'p', 0), (2, 'inventory', '7000000018', 'p', 1);`);
  D.close();
  const openIt = () => {
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '-e', `require(${JSON.stringify(path.join(__dirname, '..', 'server', 'index.js'))}).open(${JSON.stringify(f)})`], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  };
  openIt();
  const R = new DatabaseSync(f);
  const panels = () => R.prepare('SELECT login_id, portal FROM panels ORDER BY login_id, pos').all().map(r => `${r.login_id}:${r.portal}`);
  const tools = () => Object.fromEntries(R.prepare('SELECT id, tools FROM logins ORDER BY id').all().map(r => [r.id, r.tools]));
  assert.deepEqual(panels(), ['1:maintainer', '1:floor', '2:admin', '2:inventory']);
  assert.deepEqual(tools(), { 1: '', 2: 'cat,enq', 3: 'enq', 4: 'enq', 5: 'gaadi,cat' });
  R.prepare("INSERT INTO panels VALUES (1, 'inventory', '7000000051', 'p', 2)").run();   // the owner gives it back in Logins
  R.prepare("UPDATE logins SET tools = 'gaadi,enq' WHERE id = 2").run();
  openIt();
  assert.deepEqual(panels(), ['1:maintainer', '1:floor', '1:inventory', '2:admin', '2:inventory']);
  assert.equal(tools()[2], 'gaadi,enq');
  R.close();
  for (const x of [f, f + '-wal', f + '-shm']) if (fs.existsSync(x)) fs.unlinkSync(x);
});
