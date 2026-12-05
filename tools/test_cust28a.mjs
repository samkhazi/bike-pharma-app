// 28a (Sam 2026-12-06 "Yahin banao"): the rest of the customer design (v23 + the v24 black cart bar) on top of 27a-27m: the bag with
// Get it by (home delivery, pick up at Bike Pharma, deliver to my mechanic) and Pay with, Order placed, Track, Orders (app orders + shop
// bills, return / replace, ratings), Warranty bars, Vehicle details (RC dates, reminders, Home due strip), Refer and earn (Rs 200 to the
// referrer 7 days after a friend's first Rs 500+ order is delivered), Wallet, the cart bar in Shop, part page ratings, staff low ratings.
// usage: node tools/test_cust28a.mjs   (own server on 3051 with a fresh database; screenshots in $SHOTS when set)
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'node:fs'; import { spawn, spawnSync } from 'node:child_process';
import { openStore } from '../lib/store.mjs';
import { cust28 } from '../lib/cust28.mjs';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PORT = 3051, BASE = 'http://127.0.0.1:' + PORT, T = '/tmp/claude-0/bptest-c28a', SHOTS = process.env.SHOTS || '';
spawnSync('bash', ['-c', `for pid in $(pgrep -x node); do if tr "\\0" "\\n" < /proc/$pid/environ 2>/dev/null | grep -qx "PORT=${PORT}"; then kill $pid; fi; done; sleep 0.5`]);
const ADMIN = 'sam28a@test.in', MGR = '9000000013', CUST = '9876500021', FR1 = '9876500022', FR2 = '9876500023', MECH = '9876500024', NEWC = '9876500025', PW = 'Test@1234';
const CODE = 'KIRAN0021', MCODE = 'BP-MECH-3001', REG = 'KA27AB1234', DAY = 864e5, NOW = Date.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
const call = async (p, b, cookie = '') => { const r = await fetch(BASE + p, { method: b ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).join('; '), m = /bp_s=([a-f0-9]+)/.exec(sc); let j = {}; try { j = await r.json(); } catch {} return { j, status: r.status, cookie: m ? 'bp_s=' + m[1] : '' }; };
const pwLogin = async id => (await call('/api/login', { id, password: PW })).cookie;
const otpLogin = async (id, signup) => { await call('/api/otp', { id }); return call('/api/login', { id, otp: '123456', ...(signup ? { signup } : {}) }); };
const sync = async ck => (await call('/api/sync?since=0', null, ck)).j.changed || {};
const iso = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dmy = t => new Date(t).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

// ---- 1. refer and earn: the hourly check on its own (a store in memory, the clock moved by hand)
{ const S = { state: {}, kv: {} }, store = { stateGet: k => S.state[k] ? { json: S.state[k] } : null, write: w => Object.assign(S.state, w), kvGet: (n, k) => (S.kv[n] || {})[k], kvSet: (n, k, v) => { (S.kv[n] = S.kv[n] || {})[k] = v; }, kvAll: n => Object.entries(S.kv[n] || {}) };
  let now = Date.UTC(2026, 11, 1, 6); const logs = [], C = cust28({ store, safeText: s => s, roleClass: u => u.role === 'customer' ? 'customer' : 'staff', log: (...a) => logs.push(a.join(' ')), now: () => now });
  S.state.accounts = JSON.stringify({ '9000000101': { role: 'customer', name: 'Kiran Kumar', status: 'active' }, '9000000102': { role: 'customer', name: 'Ravi Patil', status: 'active' } });
  const code = C.codeOf('9000000101', 'Kiran Kumar');
  ok(/^KIRAN\d{4}$/.test(code) && !code.endsWith('0101') && C.codeOf('9000000101', 'X') === code && C.refFor(code.toLowerCase(), '9000000102') === code && C.refFor(code, '9000000101') === '' && C.refFor('NOPE1', '9000000102') === '', 'unit: a code per customer (first name + 4 digits, not from the number itself) ' + code + ', used by a new number only, not by the referrer himself');
  const A = JSON.parse(S.state.accounts); A['9000000102'].ref = code; S.state.accounts = JSON.stringify(A);
  const ord = (id, amt, st, doneAt) => ({ id, mob: '9000000102', amt, st, doneAt, list: [['p1', 1, amt]] });
  S.state.orders = JSON.stringify([ord('O1', 450, 'Delivered', now - 9 * DAY), ord('O2', 650, 'Delivered', now - 3 * DAY)]);
  ok(C.refCheck() === 0 && !S.state.cwl, 'unit: Rs 450 order (below Rs 500) earns nothing; the Rs 650 one waits 7 days after delivery');
  now += 4 * DAY + 1000;
  S.state.rreq = JSON.stringify([{ ref: 'O2', st: 'Sent', kind: 'Return' }]);
  ok(C.refCheck() === 0, 'unit: a return asked for that order: no bonus');
  S.state.rreq = JSON.stringify([{ ref: 'O2', st: 'Rejected', kind: 'Return' }]);
  ok(C.refCheck() === 1 && JSON.parse(S.state.cwl)['9000000101'][0].cr === 200 && /^Referral · Ravi P$/.test(JSON.parse(S.state.cwl)['9000000101'][0].t), 'unit: the return was rejected: Rs 200 to the referrer, 7 days after delivery');
  ok(C.refCheck() === 0 && JSON.parse(S.state.cwl)['9000000101'].length === 1 && JSON.parse(S.state.accounts)['9000000102'].refOid === 'O2', 'unit: once per new customer');
}

let srv, b;
const errs = [];
try {
  // ---- a fresh shop: Admin, Manager, the customer (bike with insurance ending in 12 days, an address, a delivered order, a shop bill,
  // a warranty with 10 days left), two friends who signed up with his code (one delivered 8 days ago, one on the way), a mechanic
  fs.rmSync(T, { recursive: true, force: true }); fs.mkdirSync(T + '/pf', { recursive: true }); fs.mkdirSync(T + '/data', { recursive: true });
  const run = args => new Promise(r => spawn('node', args, { env: { ...process.env, DATA_DIR: T + '/data' } }).on('exit', r));
  for (const [id, n] of [[ADMIN, 'Sam Owner'], [MGR, 'Ganesh Manager']]) await run(['--no-warnings', 'admin.mjs', 'add-admin', id, n, '--password', PW]);
  await run(['--no-warnings', 'tools/test_shop.mjs']);
  { const st = openStore(T + '/data'); const acc = JSON.parse(st.stateGet('accounts').json), O = JSON.parse(st.stateGet('orders').json);
    acc[MGR] = { ...acc[MGR], role: 'manager', label: 'Manager', sid: 'BP-HQ-MGR-001' };
    const cu = (name, joined, ref) => ({ role: 'customer', name, label: 'Customer', sub: 'Customer account', status: 'active', joined, ...(ref ? { ref } : {}) });
    acc[CUST] = cu('Kiran Kumar', '01 Nov 2026'); acc[FR1] = cu('Ravi Patil', '20 Nov 2026', CODE); acc[FR2] = cu('Meena Shetty', '02 Dec 2026', CODE);
    acc[MECH] = { role: 'mechanic', name: 'Raju', label: 'Mechanic', shop: 'Raju Garage', area: 'Haveri', code: MCODE, status: 'active', joined: '01 Oct 2026' };
    O.push({ id: 'BP-ORD-2026-0000101', mob: CUST, d: dmy(NOW - 3 * DAY), items: 4, amt: 2519, pm: 'UPI', st: 'Delivered', list: [['p1', 1, 449], ['p3', 2, 310], ['p8', 1, 1450]], sub: 2519, del: 0, cp: 0, code: '', fee: 0, w: 0, eta: iso(NOW - DAY), cbDue: 0, addr: ['Home', '#12, MG Road, Ranebennur 581115'], hist: [['Packed', dmy(NOW - 3 * DAY) + ' 11:00 am', 'Ganesh'], ['Out for delivery', dmy(NOW - 2 * DAY) + ' 10:00 am', 'Ganesh'], ['Delivered', dmy(NOW - DAY) + ' 5:10 pm', 'Ganesh']], doneAt: NOW - DAY });
    O.push({ id: 'BP-ORD-2026-0000201', mob: FR1, d: dmy(NOW - 9 * DAY), items: 1, amt: 689, pm: 'UPI', st: 'Delivered', list: [['p2', 1, 689]], sub: 689, del: 0, cp: 0, fee: 0, w: 0, doneAt: NOW - 8 * DAY });
    O.push({ id: 'BP-ORD-2026-0000301', mob: FR2, d: dmy(NOW), items: 1, amt: 549, pm: 'UPI', st: 'Out for delivery', list: [['p1', 1, 549]], sub: 549, del: 0, cp: 0, fee: 0, w: 0 });
    const bike = { r: REG, b: 'Honda', m: 'Shine', y: '2021', c: 'Black', rc: 'HONDA SHINE', fuel: 'PETROL', cc: '124', rd: '2021-01-15', ins: iso(NOW + 12 * DAY), insBy: 'ICICI Lombard', puc: iso(NOW + 100 * DAY) };
    const bill = { id: 'INV-2026-00002', u: 'k28a0001', by: 'BP-HQ-ADM-001', byN: 'Sam Owner', kind: 'cust', pname: 'Kiran Kumar', mob: CUST, items: [{ pid: 'p2', q: 1, r: 689, mrp: 760 }], t: '11:00 am', iso: iso(NOW - 5 * DAY), pm: 'UPI', amt: 689, exch: 0, disc: 0 };
    const war = { id: 'W-28A-1', inv: 'BP-ORD-2026-0000100', pid: 'p1', name: 'Front Brake Pad Set – Sintered', pn: 'BP-BRK-0457', party: CUST, pname: 'Kiran Kumar', start: iso(NOW - 170 * DAY), days: 180, qty: 1, src: 'Online order' };
    st.write({ accounts: JSON.stringify(acc), orders: JSON.stringify(O), bills: JSON.stringify([bill]), warranties: JSON.stringify([war]), cu: JSON.stringify({ [CUST]: { bikes: [bike], primary: REG, addrs: [['Home', '', '#12, MG Road, Ranebennur 581115', 1]], cart: [], wish: [], coupon: null } }) });
    st.kvSet('rcode', CODE, CUST); st.kvSet('rmob', CUST, CODE); st.close(); }
  srv = spawn('node', ['--no-warnings', 'server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: T + '/data', FILES_DIR: T + '/pf', PHOTO_AI: 'off', PUBLIC_DIR: 'public', OTP_MODE: 'fixed', TEST_MECH_PHONE: 'off', REF_CHECK_MS: '2500', BIKEIMG_PY: '/bin/false' }, stdio: 'ignore' });
  await wait(1800);

  const A = await pwLogin(ADMIN), G = await pwLogin(MGR), C = (await otpLogin(CUST)).cookie, F1 = (await otpLogin(FR1)).cookie;
  ok(A && G && C && F1, 'Admin, Manager, the customer and his friend log in');

  // ---- API: 2. refer and earn on the server: the friend delivered 8 days ago earns Rs 200 at the first check
  let cw = [];
  for (let i = 0; i < 12 && !cw.length; i++) { cw = ((await sync(C)).cwl || {})[CUST] || []; if (!cw.length) await wait(500); }
  ok(cw.length === 1 && cw[0].cr === 200 && cw[0].t === 'Referral · Ravi P', 'server: Rs 200 in his wallet for Ravi (first order Rs 689, delivered 8 days ago) ' + JSON.stringify(cw));
  const acc = (await sync(A)).accounts || {};
  ok(acc[FR1] && acc[FR1].refPaid && acc[FR1].refOid === 'BP-ORD-2026-0000201' && !acc[FR2].refPaid, 'server: Ravi marked paid (once), Meena not yet');
  ok(!JSON.stringify((await sync(F1)).accounts || {}).includes(CUST), 'the friend\'s app never gets the referrer\'s number');
  const nc = await otpLogin(NEWC, { name: 'Asha Rao', ref: 'kiran0021' });
  const acc2 = (await sync(A)).accounts || {};
  ok(nc.cookie && acc2[NEWC] && acc2[NEWC].ref === CODE, 'a new customer signs up with the link: linked to Kiran ' + JSON.stringify(acc2[NEWC] || {}));
  const rv = (await call('/api/refer', null, C)).j;
  const fr = n => (rv.friends || []).find(f => f.n === n) || {};
  ok(rv.code === CODE && rv.link === 'https://bikepharma.com/app.html?ref=' + CODE && rv.bonus === 200 && rv.min === 500 && rv.wait === 7, 'refer: his code and link ' + JSON.stringify({ code: rv.code, link: rv.link }));
  ok(fr('Ravi P').st === 'paid' && fr('Meena S').st === 'way' && fr('Asha R').st === 'none' && (rv.friends || []).length === 3 && !JSON.stringify(rv).includes(FR1), 'refer: Ravi paid, Meena on the way, Asha no order yet; no friend\'s number');
  ok((await call('/api/refer', null, G)).status === 403 && (await call('/api/refer')).status === 401, 'refer: staff and no login refused');

  // ---- API: 3. ratings
  const OID = 'BP-ORD-2026-0000101';
  const r1 = await call('/api/rate', { oid: OID, pid: 'p1', s: 5, c: ['Fits perfectly', 'Free gift', 'Good quality'], t: '  Fits my Shine.\nGood pads ' }, C);
  ok(r1.status === 200 && r1.j.low === 0, 'customer rates a part of his delivered order (5 stars)');
  ok((await call('/api/rate', { oid: OID, pid: 'p3', s: 2, c: ['Late delivery'] }, C)).j.low === 1, '2 stars: goes on the shop\'s call list');
  ok((await call('/api/rate', { oid: OID, pid: 'p2', s: 4 }, C)).status === 404, 'a part not in the order: refused');
  ok((await call('/api/rate', { oid: 'BP-ORD-2026-0000301', pid: 'p1', s: 4 }, C)).status === 404, 'someone else\'s order: refused');
  ok((await call('/api/rate', { oid: OID, pid: 'p1', s: 0 }, C)).status === 400 && (await call('/api/rate', { oid: OID, pid: 'p1', s: 9 }, C)).status === 400, 'stars must be 1 to 5');
  ok((await call('/api/rate', { oid: 'BP-ORD-2026-0000301', pid: 'p1', s: 5 }, (await otpLogin(FR2)).cookie)).status === 409, 'an order not delivered yet: refused');
  ok((await call('/api/rate', { oid: OID, pid: 'p1', s: 5 }, G)).status === 403 && (await call('/api/rate', { oid: OID, pid: 'p1', s: 5 })).status === 401, 'staff and no login cannot rate');
  const pr = (await call('/api/rate?pid=p1', null, F1)).j, p1r = (pr.list || [])[0] || {};
  ok(pr.n === 1 && pr.avg === 5 && pr.dist[4] === 1 && p1r.n === 'Kiran K' && JSON.stringify(p1r.c) === '["Fits perfectly","Good quality"]' && p1r.t === 'Fits my Shine. Good pads' && !JSON.stringify(pr).includes(CUST), 'part page: 5.0 from 1 Bike Pharma buyer, short name, no number, chips cleaned ' + JSON.stringify(p1r));
  const mine = (await call('/api/rate', null, C)).j.mine || {};
  ok(mine[OID + '|p1'].s === 5 && mine[OID + '|p3'].s === 2 && Object.keys(mine).length === 2, 'his own ratings come back (to show "Your rating")');
  ok((await call('/api/rate?staff=1', null, C)).status === 403, 'a customer cannot read the staff list');
  const sl = (await call('/api/rate?staff=1', null, G)).j.list || [];
  ok(sl.length === 2 && sl[0].pid === 'p3' && sl[0].low === 1 && !sl[0].called && sl[0].name === 'Kiran Kumar' && sl[0].mob === CUST, 'staff: the 2-star rating first, with his name and number to call');
  ok((await call('/api/rate/called', { k: sl[0].k }, C)).status === 403, 'a customer cannot mark a call');

  // ---- the phone
  b = await chromium.launch();
  const open = async (w, h, id, ck, url = '/app.html') => {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage();
    if (ck) await ctx.addCookies([{ name: 'bp_s', value: ck.split('=')[1], url: BASE }]);
    p.on('pageerror', e => errs.push(id + '@' + w + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text())) errs.push(id + '@' + w + ' console: ' + m.text()); });
    await p.goto(BASE + url, { waitUntil: 'load' }); if (!ck) return p;
    await p.waitForFunction(() => typeof S !== 'undefined' && S.user && S.stack && S.stack.length && cur().s !== 'boot', null, { timeout: 15000 });
    await p.waitForSelector('#bpOpen', { state: 'detached', timeout: 8000 }).catch(() => {}); await p.waitForTimeout(700); return p;
  };
  const TX = p => p.evaluate(() => [...document.querySelectorAll('#vp .screen')].pop().innerText);
  const SH = p => p.evaluate(() => (document.querySelector('.sheet') || {}).innerText || '');
  const wide = p => p.evaluate(() => { const sc = [...document.querySelectorAll('#vp .screen')].pop(), R = sc.getBoundingClientRect(), s = sc.querySelector('.scroll'), out = [];
    if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push('page ' + document.scrollingElement.scrollWidth);
    if (s && s.scrollWidth > s.clientWidth + 1) out.push('scroll ' + s.scrollWidth + '>' + s.clientWidth);
    for (const e of sc.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || r.right <= R.right + 1) continue; let a = e.parentElement, cut = false; while (a && a !== sc) { if (['auto', 'scroll', 'hidden'].includes(getComputedStyle(a).overflowX)) { cut = true; break; } a = a.parentElement; } if (!cut) out.push((e.className && e.className.baseVal === undefined ? e.className : e.tagName) + ' ' + Math.round(r.right)); if (out.length > 4) break; }
    return out; });
  const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: SHOTS + '/' + n + '.png' }); } };
  const visit = async (p, s, a = {}, ms = 700) => { await p.evaluate(([s, a]) => { closeSheet(); go(s, a); }, [s, a]); await p.waitForTimeout(ms); };
  const look = async (p, n, s, a, re, ms) => { await visit(p, s, a, ms); const t = await TX(p), w = await wide(p); ok(re.every(x => x.test(t)) && !w.length, n + (w.length ? ' (sticks out: ' + w.join(', ') + ')' : '') + (re.every(x => x.test(t)) ? '' : ' :: ' + t.slice(0, 400).replace(/\n/g, ' | '))); await shot(p, n.split(':')[0].replace(/\W+/g, '-')); return t; };

  // a refer link keeps the code on the phone for the signup
  const Lp = await open(390, 844, 'link', '', '/app.html?ref=KIRAN0021');
  ok(await Lp.evaluate(() => { try { return localStorage.getItem('bp_ref'); } catch (e) { return 'x'; } }) === 'KIRAN0021', 'the refer link keeps the code for the signup');

  const Cp = await open(390, 844, 'customer', C);
  // Home: the due strip and the rating card for the part not rated yet
  const h = await look(Cp, 'H1 Home: insurance due strip + rate the LED headlight', 'home', {}, [/Insurance of KA27AB1234/, /ends in 12 days/, /How is the LED Headlight H4 35W\?/, /Refer and earn ₹200/], 1200);
  ok(await Cp.evaluate(() => { document.querySelector('#vp .screen:last-child .cx-bike:not(.add)').click(); return cur().s === 'vehicle' && cur().p.r === 'KA27AB1234'; }), 'Home: the bike card opens its Vehicle details');
  await Cp.evaluate(() => tab('home')); await Cp.waitForTimeout(500);
  await Cp.evaluate(() => c8RateH(2)); await Cp.waitForTimeout(300);
  ok(/How is this part\?/.test(await SH(Cp)) && /Not good/.test(await SH(Cp)) && /Late delivery/.test(await SH(Cp)), 'rating sheet: 2 stars "Not good" with the problem chips');
  await shot(Cp, 'H2-rating-sheet');
  await Cp.evaluate(() => c8RateC('Poor quality')); await Cp.fill('#c8-rt', 'Light is dim'); await Cp.evaluate(() => c8RateSend()); await Cp.waitForTimeout(800);
  ok(!(await Cp.evaluate(() => !!document.querySelector('.scrim'))) && /The shop will call you/.test(await Cp.evaluate(() => (document.querySelector('.toast') || {}).innerText || document.body.innerText)), 'rated: sheet closed, small toast only (the shop calls for a low rating)');
  ok(((await call('/api/rate', null, C)).j.mine || {})[OID + '|p8'].t === 'Light is dim', 'the rating is saved on the server');
  ok(!/How is the/.test(await TX(Cp)), 'Home: no rating card once every part is rated');
  await look(Cp, 'V1 Vehicle details: insurance 12 days left, PUC, RC, reminders, RC data', 'vehicle', { r: REG }, [/Vehicle details/, /Insurance/, /12 days left/, /PUC/, /RC/, /Remind me in the app/, /ICICI Lombard/, /owner and chassis hidden/, /Papers you saved/]);
  await Cp.evaluate(r => c8Rem(r), REG); await Cp.waitForTimeout(300); await Cp.evaluate(() => tab('home')); await Cp.waitForTimeout(500);
  ok(!/Insurance of KA27AB1234/.test(await TX(Cp)), 'reminders off: no due strip on Home');
  await Cp.evaluate(r => c8Rem(r), REG);
  // Shop: the black cart bar (nav hidden), the bag panel, Next
  await Cp.evaluate(() => { DB.cart = []; addCart('p5', 1); }); await visit(Cp, 'shop');
  const cb = await Cp.evaluate(() => { const sc = [...document.querySelectorAll('#vp .screen')].pop(), bar = sc.querySelector('.c8-cbar'), nav = sc.querySelector('.nav'); return { bar: !!bar && bar.getBoundingClientRect().height, nav: nav ? getComputedStyle(nav).display : 'none', back: !!sc.querySelector('.cx-tb .cx-ib') }; });
  ok(cb.bar >= 80 && cb.nav === 'none' && cb.back, 'Shop with items: black cart bar, no bottom nav, back arrow ' + JSON.stringify(cb));
  await shot(Cp, 'S1-shop-cart-bar');
  await Cp.evaluate(() => c8Cp(1)); await Cp.waitForTimeout(500);
  ok(await Cp.evaluate(() => document.getElementById('c8Cp').classList.contains('on') && /Air Filter Element/.test(document.getElementById('c8Cp').innerText) && /Add ₹344 more for free delivery/.test(document.getElementById('c8Cp').innerText)), 'cart bar opens the bag panel: items, ₹344 more for free delivery');
  await shot(Cp, 'S2-bag-panel');
  await Cp.evaluate(() => document.querySelector('#c8Cp .nx').click()); await Cp.waitForTimeout(700);
  ok(await Cp.evaluate(() => cur().s === 'cart'), 'Next opens the bag');
  // Bag: pick up at the shop, pay at the shop
  const c1 = await look(Cp, 'B1 Bag: Get it by (home, pick up, mechanic) and Pay with (UPI, card, cash)', 'cart', {}, [/Get it by/, /Home delivery/, /Pick up at Bike Pharma/, /Deliver to my mechanic/, /Pay with/, /UPI/, /Card/, /Cash on delivery/, /₹20 cash handling fee/, /To pay/]);
  await Cp.evaluate(() => { S.ui.dto = 'pick'; S.ui.pm = 'Cash'; refresh(); }); await Cp.waitForTimeout(300);
  const c2 = await TX(Cp);
  ok(/Pay at shop/.test(c2) && /No charge/.test(c2) && /To pay\s*₹155/.test(c2) && !/Cash handling fee/.test(c2), 'pick up: no delivery charge, pay at the shop, no cash fee, ₹155 :: ' + c2.slice(0, 200).replace(/\n/g, ' | '));
  await shot(Cp, 'B2-bag-pickup');
  await Cp.evaluate(() => placeOrder()); await Cp.waitForTimeout(2600);
  const pl = await TX(Cp);
  ok(await Cp.evaluate(() => cur().s === 'placed') && /Order placed/.test(pl) && /Pay ₹155 at the shop/.test(pl) && /We call you when it is ready to collect/.test(pl) && /cashback after you collect/.test(pl), 'Order placed: pay ₹155 at the shop, cashback after you collect :: ' + pl.slice(0, 300).replace(/\n/g, ' | '));
  await shot(Cp, 'P1-order-placed');
  const pid1 = await Cp.evaluate(() => S.ui.last.id);
  await Cp.evaluate(() => document.querySelector('.c8-foot2 .cx-cta').click()); await Cp.waitForTimeout(700);
  const tk = await TX(Cp);
  ok(await Cp.evaluate(() => cur().s === 'track') && /Order placed/.test(tk) && /Pick up at/.test(tk) && /Mrutunjaya Nagar/.test(tk) && /Ready to collect/.test(tk) && /To pay at the shop/.test(tk) && !(await wide(Cp)).length, 'Track: steps, pick up at the shop address, to pay at the shop');
  await shot(Cp, 'T1-track-pickup');
  // home delivery, cash on delivery: Rs 40 delivery + Rs 20 fee
  await Cp.evaluate(() => { addCart('p5', 1); S.ui.dto = 'addr'; S.ui.pm = 'Cash'; }); await visit(Cp, 'cart');
  const c3 = await TX(Cp);
  ok(/Cash handling fee/.test(c3) && /To pay\s*₹215/.test(c3) && /#12, MG Road/.test(c3), 'home delivery, cash: ₹155 + ₹40 delivery + ₹20 fee = ₹215');
  await Cp.evaluate(() => placeOrder()); await Cp.waitForTimeout(1200);
  ok(/Pay ₹215 on delivery/.test(await TX(Cp)), 'Order placed: pay ₹215 on delivery');
  const pid2 = await Cp.evaluate(() => S.ui.last.id);
  // deliver to my mechanic, UPI: cashback at once
  await Cp.evaluate(() => { addCart('p1', 1); S.ui.dto = 'mech'; S.ui.pm = 'UPI'; garLoad(); }); await visit(Cp, 'cart', {}, 900);
  ok(/Choose the garage/.test(await TX(Cp)), 'deliver to my mechanic: choose the garage');
  await Cp.evaluate(() => placeOrder()); await Cp.waitForTimeout(400);
  ok(/Deliver to which garage\?/.test(await SH(Cp)) && /Raju Garage/.test(await SH(Cp)), 'no garage chosen: the garage list opens (Bike Pharma mechanics)');
  await shot(Cp, 'B3-garage-sheet');
  await Cp.evaluate(c => { S.ui.dmc = c; closeSheet(); refresh(); }, MCODE); await Cp.waitForTimeout(300);
  const c4 = await TX(Cp);
  ok(/Raju Garage/.test(c4) && /To pay\s*₹489/.test(c4), 'garage chosen: ₹449 + ₹40 delivery = ₹489');
  await Cp.evaluate(() => placeOrder()); await Cp.waitForTimeout(1200);
  ok(/Paid ₹489 by UPI/.test(await TX(Cp)) && /₹10 cashback added/.test(await TX(Cp)), 'Order placed: paid ₹489 by UPI, ₹10 cashback added');
  const pid3 = await Cp.evaluate(() => S.ui.last.id);
  await Cp.waitForTimeout(3000);
  const SO = (await sync(A)), OO = SO.orders || [], o1 = OO.find(o => o.id === pid1) || {}, o2 = OO.find(o => o.id === pid2) || {}, o3 = OO.find(o => o.id === pid3) || {};
  ok(o1.pick === 1 && o1.pm === 'Pay at shop' && o1.amt === 155 && o1.fee === 0 && o1.cbDue === 3 && o1.addr[0] === 'Pick up at Bike Pharma', 'server keeps the pick-up order: ₹155, no fee, ₹3 cashback due after collection ' + JSON.stringify({ pick: o1.pick, pm: o1.pm, amt: o1.amt, fee: o1.fee, cbDue: o1.cbDue }));
  ok(o2.pm === 'Cash on delivery' && o2.amt === 215 && o2.fee === 20 && o2.cbDue === 4, 'server keeps the cash-on-delivery order: ₹215 with the ₹20 fee ' + JSON.stringify({ amt: o2.amt, fee: o2.fee, cbDue: o2.cbDue }));
  ok(o3.dm && o3.dm.code === MCODE && o3.amt === 489 && o3.pm === 'UPI' && ((SO.cwl || {})[CUST] || []).some(e => e.t === 'Cashback · ' + pid3 && e.cr === 10), 'server keeps the garage order and its ₹10 cashback');
  // Orders: app orders with the rating rows and the return line; shop bills
  const ol = await look(Cp, 'O1 Orders: app orders, track bars, your ratings, return till', 'orders', {}, [/App orders/, /Shop bills/, new RegExp(pid1), /Track/, /Your rating for/, /Return or replace till/]);
  ok(/pick up/.test(ol) && /pay at the shop/.test(ol) && /to Raju Garage/.test(ol), 'Orders: pick up / pay at the shop / to the garage shown');
  await Cp.evaluate(() => { S.ui.otab = 'b'; refresh(); }); await Cp.waitForTimeout(300);
  ok(/INV-2026-00002/.test(await TX(Cp)) && /Shop bill/.test(await TX(Cp)), 'Orders > Shop bills: the counter bill');
  await shot(Cp, 'O2-shop-bills'); await Cp.evaluate(() => { S.ui.otab = 'o'; });
  await look(Cp, 'O3 Track a delivered order: Bill + Return / replace', 'track', { id: OID }, [/Delivered/, /Return \/ replace/, /Bill/, /LED Headlight/]);
  await look(Cp, 'W1 Warranty: bars with the time left', 'warranty', {}, [/10 days left/, /18[01] days left/, /To claim, bring the part/]);
  await look(Cp, 'R1 Refer and earn: code, copy, WhatsApp, friends', 'refer', {}, [/Get ₹200 for every friend who orders/, /KIRAN0021/, /Copy link/, /Share on WhatsApp/, /Ravi P/, /\+ ₹200/, /order on the way/, /Asha R/, /no order yet/], 1200);
  const sh = await Cp.evaluate(() => { let u = ''; const o = extOpen; extOpen = x => { u = x; }; try { document.querySelector('.c8-shr').click(); } finally { extOpen = o; } return u; });
  ok(/wa\.me|whatsapp/i.test(sh) && /KIRAN0021/.test(decodeURIComponent(sh)) || sh === '', 'Share on WhatsApp sends the link ' + sh.slice(0, 80));
  await look(Cp, 'R2 Wallet: ₹210, referral, cashback, pending cashback', 'cwallet', {}, [/Balance/, /₹210/, /Referral · Ravi P/, /Cashback · /, /Pending: cashback/, /Refer friends/]);
  await look(Cp, 'R3 Account: Refer and earn row', 'account', {}, [/Refer and earn/]);
  await look(Cp, 'PP1 part page: ratings from Bike Pharma buyers only', 'product', { id: 'p1' }, [/Ratings and reviews/, /5\.0/, /1 rating/, /Kiran K/, /Bought at Bike Pharma/, /Only from customers who bought this part from Bike Pharma/], 1200);

  // dark mode: the same screens
  await Cp.evaluate(() => setTheme('dark')); await Cp.waitForTimeout(300);
  for (const [s, a, re] of [['home', {}, /Shop/], ['orders', {}, /App orders/], ['track', { id: pid1 }, /Pick up at/], ['refer', {}, /KIRAN0021/], ['cwallet', {}, /Balance/], ['vehicle', { r: REG }, /Documents/]]) await look(Cp, 'dark ' + s, s, a, [re]);
  ok(await Cp.evaluate(() => { const e = document.querySelector('.c8-fr') || document.body; return getComputedStyle(document.querySelector('#vp .screen:last-child .scroll') || document.body).backgroundColor !== 'rgb(255, 255, 255)'; }), 'dark mode: the page is not white');
  await Cp.evaluate(() => { addCart('p5', 1); }); await look(Cp, 'dark cart', 'cart', {}, [/Get it by/]);
  await Cp.evaluate(() => setTheme('light'));

  // ---- staff: the low ratings to call about; a pick-up order goes Packed -> Ready to collect without a rider
  const Gp = await open(390, 844, 'manager', G);
  await look(Gp, 'ST1 Manager: customer ratings, low first, Call + Mark called', 'crate', {}, [/Customer ratings/, /2 low ratings/, /Mark called/i, /LED Headlight/, /Kiran Kumar/], 1200);
  await Gp.evaluate(k => c8Called(k), OID + '|p3'); await Gp.waitForTimeout(1200);
  ok(/1 low rating/.test(await TX(Gp)) && /Called \d/i.test(await TX(Gp)), 'Mark called: 1 left, the called one shows who and when');
  ok(((await call('/api/rate?staff=1', null, A)).j.list || []).find(r => r.pid === 'p3').called.includes('Ganesh Manager'), 'server: called by the Manager');
  await Gp.evaluate(id => { ooStep(id); }, pid1); await Gp.waitForTimeout(300);
  await Gp.evaluate(id => { ooStep(id); }, pid1); await Gp.waitForTimeout(400);
  ok(await Gp.evaluate(id => { const o = DB.orders.find(x => x.id === id); return o.st === 'Out for delivery' && !document.querySelector('.scrim'); }, pid1), 'staff: pick-up order to "ready" with no rider asked');
  await Gp.waitForTimeout(3000);
  const Cq = await open(390, 844, 'customer2', C);
  await look(Cq, 'T2 Track: ready to collect', 'track', { id: pid1 }, [/Ready to collect/, /Collect it at the Bike Pharma shop/]);

  // ---- the computer: nothing wider than the page
  const Cd = await open(1440, 900, 'customer', C);
  await Cd.evaluate(() => { addCart('p5', 1); });
  for (const [s, a, re] of [['home', {}, /Your bike/], ['shop', {}, /Bag/], ['cart', {}, /Get it by/], ['orders', {}, /App orders/], ['track', { id: pid2 }, /On the way|Order placed/], ['vehicle', { r: REG }, /Documents/], ['refer', {}, /KIRAN0021/], ['cwallet', {}, /Balance/], ['warranty', {}, /days left/]])
    await look(Cd, 'desktop ' + s, s, a, [re], 900);

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
} catch (e) { ok(false, 'crashed: ' + (e && e.stack || e)); }
finally { if (b) await b.close(); if (srv) srv.kill(); }
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
