// 26a (Sam 2026-12-05 "Sab 5", Figma page "Mechanic app (5 Dec)"): customers find Bike Pharma's own mechanics by area (Call, WhatsApp,
// Directions), "Ask this mechanic" (Accept / Decline, the number only after Accept, not a booking), the mechanic app in the 13 Nov look
// (home, requests, wallet, udhaar, bag, bills, customers, account, garage profile), Admin pays out a wallet (note must), Manager receives
// payments, a new mechanic's udhaar starts at Rs 0 while the mechanics already here keep Rs 25,000.
// usage: node tools/test_mech26a.mjs   (own server on 3049 with a fresh database; screenshots in $SHOTS when set)
import { chromium } from '/opt/node22/lib/node_modules/playwright/index.mjs';
import fs from 'node:fs'; import { spawn, spawnSync } from 'node:child_process';
import { openStore } from '../lib/store.mjs';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const PORT = 3049, BASE = 'http://127.0.0.1:' + PORT, T = '/tmp/claude-0/bptest-m26a', SHOTS = process.env.SHOTS || '';
spawnSync('bash', ['-c', `for pid in $(pgrep -x node); do if tr "\\0" "\\n" < /proc/$pid/environ 2>/dev/null | grep -qx "PORT=${PORT}"; then kill $pid; fi; done; sleep 0.5`]);
const ADMIN = 'sam26a@test.in', MGR = '9000000012', CUST = '9876500011', MECH = '9876500012', NEWM = '9876500013', PW = 'Test@1234', CODE = 'BP-MECH-2007';
const wait = ms => new Promise(r => setTimeout(r, ms));
const call = async (p, b, cookie = '', raw = null) => { const r = await fetch(BASE + p, { method: b || raw ? 'POST' : 'GET', headers: { 'Content-Type': raw ? 'application/octet-stream' : 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: raw || (b ? JSON.stringify(b) : undefined) });
  const sc = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).join('; '), m = /bp_s=([a-f0-9]+)/.exec(sc); let j = {}; try { j = await r.json(); } catch {} return { j, status: r.status, type: r.headers.get('content-type') || '', cookie: m ? 'bp_s=' + m[1] : '' }; };
const pwLogin = async id => (await call('/api/login', { id, password: PW })).cookie;
const otpLogin = async id => { await call('/api/otp', { id }); return (await call('/api/login', { id, otp: '123456' })).cookie; };
const sync = async ck => (await call('/api/sync?since=0', null, ck)).j.changed || {};
const isoDay = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
let srv, b;
const errs = [];
try {
  // ---- a fresh shop: the test parts, Admin, Manager, a customer, a mechanic who bought today (Bajaj parts), a commission in his wallet
  fs.rmSync(T, { recursive: true, force: true }); fs.mkdirSync(T + '/pf', { recursive: true }); fs.mkdirSync(T + '/data', { recursive: true });
  const run = args => new Promise(r => spawn('node', args, { env: { ...process.env, DATA_DIR: T + '/data' } }).on('exit', r));
  for (const [id, n] of [[ADMIN, 'Sam Owner'], [MGR, 'Ganesh Manager']]) await run(['--no-warnings', 'admin.mjs', 'add-admin', id, n, '--password', PW]);
  await run(['--no-warnings', 'tools/test_shop.mjs']);
  { const st = openStore(T + '/data'); const acc = JSON.parse(st.stateGet('accounts').json);
    acc[MGR] = { ...acc[MGR], role: 'manager', label: 'Manager', sid: 'BP-HQ-MGR-001' };
    acc[CUST] = { role: 'customer', name: 'Kiran Customer', label: 'Customer', sub: 'Customer account', status: 'active', joined: '01 Nov 2026' };
    acc[MECH] = { role: 'mechanic', name: 'Raju', label: 'Mechanic', shop: 'Raju Garage', area: 'Haveri', code: CODE, status: 'active', joined: '01 Oct 2026' };
    const bill = { id: 'INV-2026-00001', u: 'k26a0001', by: 'BP-HQ-ADM-001', byN: 'Sam Owner', kind: 'mech', pname: 'Raju Garage', mob: MECH, items: [{ pid: 'p3', q: 2, r: 262, mrp: 345 }, { pid: 'p1', q: 1, r: 389, mrp: 549 }], p: CODE, t: '10:30 am', iso: isoDay(), pm: 'Cash', amt: 913, exch: 0, disc: 0 };
    st.write({ accounts: JSON.stringify(acc), bills: JSON.stringify([bill]), mwl: JSON.stringify({ [CODE]: [{ d: '01 Dec', t: 'Commission on INV-2026-00000', cr: 120 }] }) }); st.close(); }
  srv = spawn('node', ['--no-warnings', 'server.mjs'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: T + '/data', FILES_DIR: T + '/pf', PHOTO_AI: 'off', PUBLIC_DIR: 'public', OTP_MODE: 'fixed', TEST_MECH_PHONE: 'off', MECH_ONB_URL: 'http://127.0.0.1:9/__pub/mech-onboard' }, stdio: 'ignore' });
  await wait(1800);

  // ---- API: 4. the mechanic already here keeps Rs 25,000 (written once at start)
  const A = await pwLogin(ADMIN), G = await pwLogin(MGR), C = await otpLogin(CUST), M = await otpLogin(MECH);
  ok(A && G && C && M, 'Admin, Manager, customer and mechanic log in');
  const S0 = await sync(A), vo = (S0.vOver || {})[CODE] || {};
  ok(vo.limit === 25000 && vo.old === 1, 'the mechanic already here keeps his Rs 25,000 udhaar limit ' + JSON.stringify(vo));

  // ---- API: 1. the garages list
  const gl = (await call('/api/mechs', null, C)).j.list || [], g = gl.find(x => x.code === CODE) || {};
  ok(gl.length === 1 && g.n === 'Raju Garage' && g.area === 'Haveri' && g.ph === MECH && g.b6 === 1 && g.last === isoDay() && g.tier === 'Bronze' && JSON.stringify(g.br) === '["Bajaj"]', 'customer: Raju Garage listed (bought today, works on Bajaj) ' + JSON.stringify(g));
  ok((await call('/api/mechs')).status === 401, 'no login: no garages');

  // ---- API: 2. Ask this mechanic
  const ask = { code: CODE, bike: { b: 'Honda', m: 'Shine', r: 'ka27ab1234', y: '2021' }, need: 'Repair', note: 'Brake noise', area: 'Haveri' };
  const r1 = await call('/api/mreq', ask, C);
  ok(r1.status === 200 && /^RQ-[A-F0-9]{10}$/.test(r1.j.id || ''), 'customer asks Raju Garage');
  ok((await call('/api/mreq', ask, C)).status === 409, 'asking the same mechanic again while he has not answered: refused');
  ok((await call('/api/mreq', { ...ask, need: 'Lunch' }, C)).status === 409 || (await call('/api/mreq', { ...ask, code: 'BP-MECH-9999' }, C)).status === 404, 'a garage not on the list: refused');
  ok((await call('/api/mreq', ask, M)).status === 403, 'a mechanic cannot ask');
  let ml = (await call('/api/mreq', null, M)).j, q = (ml.list || [])[0] || {};
  ok(ml.n === 1 && q.id === r1.j.id && q.cn === 'Kiran C' && !q.mob && q.bike.r === 'KA27AB1234' && q.need === 'Repair', 'mechanic: the request with a short name and no number before Accept');
  let cl = (await call('/api/mreq', null, C)).j.list || [];
  ok(cl.length === 1 && cl[0].st === 'new' && !cl[0].ph && cl[0].gn === 'Raju Garage', 'customer: waiting, no number yet');
  const acc1 = await call('/api/mreq/act', { id: r1.j.id, act: 'ok' }, M);
  ok(acc1.j.ok && acc1.j.st === 'ok' && acc1.j.mob === CUST && acc1.j.cn === 'Kiran Customer', 'mechanic accepts: he gets the name and number');
  cl = (await call('/api/mreq', null, C)).j.list || [];
  ok(cl[0].st === 'ok' && cl[0].ph === MECH, 'customer: accepted, the garage number shows');
  ok((await call('/api/mreq/act', { id: r1.j.id, act: 'no' }, M)).status === 409 && (await call('/api/mreq/act', { id: r1.j.id, act: 'cancel' }, C)).status === 409, 'an answered request cannot be answered or cancelled again');
  ok((await call('/api/mreq/act', { id: r1.j.id, act: 'ok' }, G)).status === 403, 'staff cannot answer for the mechanic');

  // ---- API: garage profile + photo
  const pr = await call('/api/gprof', { tm: '9:30 AM - 8 PM, Sunday off', ph: '+91 98765 00099', ad: 'Near the bus stand, Haveri' }, M);
  ok(pr.j.ok && pr.j.p.tm === '9:30 AM - 8 PM, Sunday off' && pr.j.p.ph === '9876500099', 'mechanic saves his timings, phone for customers and address');
  ok((await call('/api/gprof', { ph: '12345' }, M)).status === 400, 'a wrong phone is refused');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  const up = await call('/api/gphoto', null, M, png);
  ok(/^\/api\/gphoto\/[a-f0-9]{32}\.png$/.test(up.j.url || ''), 'garage photo uploaded');
  ok((await call('/api/gphoto', null, C, png)).status === 403, 'a customer cannot add garage photos');
  ok((await call('/api/gprof', { photos: [up.j.url] }, M)).j.ok && (await call('/api/gprof', { photos: ['/api/gphoto/' + 'a'.repeat(32) + '.png'] }, M)).status === 400, 'profile keeps his own photo, refuses one he did not add');
  const ph = await call(up.j.url, null, C);
  ok(ph.status === 200 && /image\/png/.test(ph.type) && (await call(up.j.url)).status === 401, 'the photo shows to a logged-in customer, not without a login');
  const g2 = ((await call('/api/mechs', null, C)).j.list || [])[0] || {};
  ok(g2.tm === '9:30 AM - 8 PM, Sunday off' && g2.ph === '9876500099' && g2.ad === 'Near the bus stand, Haveri' && g2.photos.length === 1, 'customers see the new profile at once');
  ok((await call('/api/gprof', { tm: 'x' }, C)).status === 403 && (await call('/api/gprof?code=' + CODE, null, G)).j.code === CODE, 'customer cannot change a profile; Manager can read it');

  // ---- the phone and the computer
  b = await chromium.launch();
  // logged in with the session the API test made (a second OTP inside 30 s is refused by design)
  const open = async (w, h, id, ck) => {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }), p = await ctx.newPage();
    await ctx.addCookies([{ name: 'bp_s', value: ck.split('=')[1], url: BASE }]);
    p.on('pageerror', e => errs.push(id + '@' + w + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/i.test(m.text())) errs.push(id + '@' + w + ' console: ' + m.text()); });
    await p.goto(BASE + '/app.html', { waitUntil: 'load' }); await p.waitForFunction(() => typeof S !== 'undefined' && S.user && S.stack && S.stack.length && cur().s !== 'boot', null, { timeout: 15000 });
    await p.waitForSelector('#bpOpen', { state: 'detached', timeout: 8000 }).catch(() => {}); await p.waitForTimeout(700); return p;
  };
  const TX = p => p.evaluate(() => [...document.querySelectorAll('#vp .screen')].pop().innerText);
  const SH = p => p.evaluate(() => (document.querySelector('.sheet') || {}).innerText || '');
  // nothing sticks out to the side: the page, the screen's scroll box, and no element past the screen's right edge (side-scrolling rows aside)
  const wide = p => p.evaluate(() => { const sc = [...document.querySelectorAll('#vp .screen')].pop(), R = sc.getBoundingClientRect(), s = sc.querySelector('.scroll'), out = [];
    if (document.scrollingElement.scrollWidth > innerWidth + 1) out.push('page ' + document.scrollingElement.scrollWidth);
    if (s && s.scrollWidth > s.clientWidth + 1) out.push('scroll ' + s.scrollWidth + '>' + s.clientWidth);
    for (const e of sc.querySelectorAll('*')) { const r = e.getBoundingClientRect(); if (!r.width || r.right <= R.right + 1) continue; let a = e.parentElement, cut = false; while (a && a !== sc) { if (['auto', 'scroll', 'hidden'].includes(getComputedStyle(a).overflowX)) { cut = true; break; } a = a.parentElement; } if (!cut) out.push((e.className && e.className.baseVal === undefined ? e.className : e.tagName) + ' ' + Math.round(r.right)); if (out.length > 4) break; }
    return out; });
  const shot = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: SHOTS + '/' + n + '.png' }); } };
  const visit = async (p, s, a = {}, ms = 600) => { await p.evaluate(([s, a]) => { closeSheet(); go(s, a); }, [s, a]); await p.waitForTimeout(ms); };
  const look = async (p, n, s, a, re, ms) => { await visit(p, s, a, ms); const t = await TX(p), w = await wide(p); ok(re.every(x => x.test(t)) && !w.length, n + (w.length ? ' (sticks out: ' + w.join(', ') + ')' : '') + (re.every(x => x.test(t)) ? '' : ' :: ' + t.slice(0, 300).replace(/\n/g, ' | '))); await shot(p, n.split(':')[0].replace(/\W+/g, '-')); return t; };

  // ---- customer, phone: A1 list, home card, A2 garage page, A3 ask sheet, A4 my requests
  const Cp = await open(390, 844, 'customer', C);
  await Cp.evaluate(() => q6Gar(true)); await Cp.waitForTimeout(800);
  await look(Cp, 'A1 customer Mechanics list: area, Call, WhatsApp, Directions, only Bike Pharma garages', 'service', {}, [/Raju Garage/, /Haveri/, /Call/, /WhatsApp/, /Directions/, /buy their parts from Bike Pharma/i]);
  await look(Cp, 'customer home: the nearest Bike Pharma mechanic', 'home', {}, [/Bike Pharma mechanics/, /Raju Garage/]);
  const a2 = await look(Cp, 'A2 garage page: verified, timings, why trust it', 'mgar', { code: CODE }, [/Verified by Bike Pharma/, /Why you can trust this garage/, /9:30 AM - 8 PM/, /Near the bus stand/]);
  ok(/Accepted|Call/.test(a2), 'A2: his accepted request shows (Call)');
  await Cp.evaluate(c => q6Ask(c), CODE); await Cp.waitForTimeout(400);
  ok(/Ask Raju Garage/.test(await SH(Cp)) && /Not a booking/.test(await SH(Cp)), 'A3 ask sheet: bike, need, note; not a booking');
  await Cp.evaluate(() => q6AskSend()); await Cp.waitForTimeout(300);
  ok(/Pick your bike/.test(await Cp.evaluate(() => (document.getElementById('q6ke') || {}).textContent || '')), 'A3: no bike picked: asks for the bike');
  await Cp.fill('#q6km', 'Splendor Plus'); await Cp.evaluate(() => q6AskSet('need', 'Service')); await Cp.fill('#q6kn', 'Oil change and chain sound');
  const fit = await Cp.evaluate(() => { const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; }, sc = [...document.querySelectorAll('#vp .screen')].pop();
    return { sheet: r(document.querySelector('.sheet')), scrim: r(document.querySelector('.scrim')), screen: r(sc), vp: r(document.getElementById('vp')), sl: [document.scrollingElement.scrollLeft, document.getElementById('vp').scrollLeft, sc.scrollLeft, (document.querySelector('.scrim') || {}).scrollLeft], w: innerWidth }; });
  ok(fit.sheet && fit.sheet[0] >= 0 && fit.sheet[1] <= fit.w && !fit.sl.some(Boolean), 'A3: the sheet sits inside the phone screen ' + JSON.stringify(fit));
  await shot(Cp, 'A3-ask-sheet');
  await Cp.evaluate(() => q6AskSend()); await Cp.waitForTimeout(1200);
  ok(await Cp.evaluate(() => cur().s === 'myreq' && !document.querySelector('.scrim')), 'A3: sent, My requests opens');
  ml = (await call('/api/mreq', null, M)).j;
  const r2 = (ml.list || []).find(x => x.st === 'new') || {};
  ok(ml.n === 1 && r2.bike && r2.bike.m === 'Splendor Plus' && r2.need === 'Service' && r2.note === 'Oil change and chain sound', 'the mechanic gets the new request from the app');
  await look(Cp, 'A4 My requests: waiting + accepted (with Call)', 'myreq', {}, [/Waiting/, /Accepted/, /Splendor Plus/, /Cancel request/], 900);

  // ---- mechanic, phone: B1-B9 and the rest
  const Mp = await open(390, 844, 'mechanic', M);
  await Mp.evaluate(() => { q6Rq(true); q6Me(true); }); await Mp.waitForTimeout(900);
  await look(Mp, 'B1 mechanic home: garage, code, 1 customer asking, this month', 'mhome', {}, [/Raju Garage/, /BP-MECH-2007/, /1 customer is asking you/, /Spent on parts/, /Saved vs MRP/, /Wallet/]);
  ok(await Mp.evaluate(() => /Saved vs MRP[\s\S]*₹326/.test([...document.querySelectorAll('#vp .screen')].pop().innerText)), 'B1: saved vs MRP = (345-262)×2 + (549-389) = ₹326');
  await look(Mp, 'B2 requests: New · 1 with Accept / Decline', 'mreq', {}, [/New · 1/, /Accept/, /Decline/, /Kiran C/]);
  await Mp.evaluate(() => { const bt = [...document.querySelectorAll('#vp .screen:last-child .q6cta')].find(x => x.textContent.trim() === 'Accept'); bt.click(); }); await Mp.waitForTimeout(1200);
  const b3 = await TX(Mp);
  ok(await Mp.evaluate(() => cur().s === 'mreqv') && /Kiran Customer/.test(b3) && /98765\s?00011|9876500011/.test(b3), 'B3 accepted: the customer\'s full name and number');
  await shot(Mp, 'B3-accepted');
  await look(Mp, 'B4 wallet: ₹120 commission, earned / used / paid out', 'wallet', {}, [/₹120/, /Earned/, /Paid out/]);
  await look(Mp, 'B5 udhaar: his old ₹25,000 limit', 'credit', {}, [/25,000/]);
  const sp = await look(Mp, 'mechanic shop: parts with his prices', 'mshop', {}, [/Front Brake Pad Set/, /In stock/]);
  await look(Mp, 'mechanic part page: Add to bag', 'mproduct', { id: 'p3' }, [/Rear Brake Shoe Assembly/, /Add to bag/]);
  await Mp.evaluate(() => { q6BagAdd('p3', 2); q6BagAdd('p1', 1); });
  const b6 = await look(Mp, 'B6 bag: get it by, pay by, wallet up to 10%, Send order', 'mbag', {}, [/Rear Brake Shoe Assembly/, /Use wallet/, /up to 10%/, /Send order/]);
  ok(/Udhaar/.test(b6), 'B6: udhaar shows as a way to pay');
  await look(Mp, 'B7 bills: his purchase INV-2026-00001', 'mbills', {}, [/INV-2026-00001/]);
  await look(Mp, 'B8 my customers', 'mcust', {}, [/customer/i]);
  await look(Mp, 'B9 account: code, Log out', 'maccount', {}, [/BP-MECH-2007/, /Log out/]);
  await look(Mp, 'garage profile: timings, phone, photos', 'gprof', {}, [/Timings|timings/, /Photos|photos/]);
  await look(Mp, 'my savings', 'msave', {}, [/₹326/]);
  await look(Mp, 'Verified badge (no QR)', 'mverif', {}, [/Verified/]);
  ok(await Mp.evaluate(() => !/qrSvg|<svg[^>]*qr/i.test([...document.querySelectorAll('#vp .screen')].pop().innerHTML)), 'Verified badge: no fake QR');
  await look(Mp, 'customer parts list', 'mcparts', {}, [/Customer parts|customer parts/i]);
  await Mp.evaluate(() => go('mhome')); await Mp.waitForTimeout(400);
  ok(!/customer is asking you|customers are asking you/.test(await TX(Mp)), 'B1: no "asking you" card once answered');

  // ---- the computer: the same pages, nothing wider than the page
  const Md = await open(1440, 900, 'mechanic', M);
  await Md.evaluate(() => { q6Rq(true); q6Me(true); q6BagAdd('p3', 2); }); await Md.waitForTimeout(900);   // the bag is kept on each phone / browser
  for (const [s, a, re] of [['mhome', {}, /Raju Garage/], ['mreq', {}, /Accepted/], ['wallet', {}, /₹120/], ['credit', {}, /25,000/], ['mshop', {}, /Front Brake/], ['mbag', {}, /Send order/], ['mbills', {}, /INV-2026-00001/], ['gprof', {}, /Photos|photos/]])
    await look(Md, 'desktop mechanic ' + s, s, a, [re]);
  const Cd = await open(1440, 900, 'customer', C); await Cd.evaluate(() => q6Gar(true)); await Cd.waitForTimeout(800);
  for (const [s, a, re] of [['service', {}, /Raju Garage/], ['mgar', { code: CODE }, /Verified by Bike Pharma/], ['myreq', {}, /Accepted/]]) await look(Cd, 'desktop customer ' + s, s, a, [re], 900);

  // ---- Admin: C3 wallet payout (cash, note must), Manager: receive payments, no payout
  const Ap = await open(390, 844, 'admin', A);
  await look(Ap, 'C3 Admin wallet payout: balance ₹120, Cash / UPI, note must', 'mwpay', { code: CODE }, [/₹120/, /Cash/, /UPI/, /Note \(must\)/]);
  await Ap.evaluate(() => q6Payout()); await Ap.waitForTimeout(200);
  ok(/Write a note/.test(await Ap.evaluate(() => document.getElementById('q6pe').textContent)), 'C3: no note: not paid');
  await Ap.fill('#q6pa', '150'); await Ap.fill('#q6pn', 'Nov commission at the counter'); await Ap.evaluate(() => q6Payout()); await Ap.waitForTimeout(200);
  ok(/More than his wallet balance/.test(await Ap.evaluate(() => document.getElementById('q6pe').textContent)), 'C3: more than the balance: not paid');
  await Ap.fill('#q6pa', '100'); await Ap.evaluate(() => q6Payout()); await Ap.waitForTimeout(3500);
  const W = ((await sync(A)).mwl || {})[CODE] || [], po = W.find(x => x.po) || {};
  ok(po.dr === 100 && po.m === 'Cash' && po.n === 'Nov commission at the counter' && po.by === 'Sam Owner', 'C3: payout saved on the server with the note ' + JSON.stringify(po));
  const mw = ((await sync(M)).wl || []).find(x => x.po) || {};
  ok(mw.dr === 100 && mw.n === 'Nov commission at the counter', 'the mechanic sees the payout in his wallet history');
  const Gp = await open(390, 844, 'manager', G);
  ok(await Gp.evaluate(() => allowed('receive') && allowed('pendpay') && allowed('mechdues') && !allowed('mwpay')), 'Manager: Receive payment + Mechanic udhaar, no wallet payout');
  await look(Gp, 'Manager: Mechanic udhaar list opens', 'mechdues', {}, [/Mechanic outstanding/]);
  await Gp.evaluate(c => crLimEdit(c), CODE); await Gp.waitForTimeout(300);
  const c2 = await SH(Gp);
  ok(/Udhaar · Raju Garage/.test(c2) && /On · ₹25,000 limit/.test(c2) && /You are Manager: you can set up to ₹50,000/.test(c2) && /0 switches udhaar off/.test(c2), 'C2 set limit: now On ₹25,000, the Manager sets up to ₹50,000, 0 = off');
  await Gp.evaluate(() => closeSheet());
  await visit(Gp, 'mwpay', { code: CODE }); ok(await Gp.evaluate(() => !document.getElementById('q6pa') && !/Pay out/.test([...document.querySelectorAll('#vp .screen')].pop().innerText)), 'Manager cannot open the payout page (no amount, no Pay out)');
  await Gp.evaluate(c => { mwAdd(c, { t: 'Paid out by Cash', dr: 20, po: 1, m: 'Cash', n: 'x' }); save(); }, CODE); await Gp.waitForTimeout(3500);
  ok((((await sync(A)).mwl || {})[CODE] || []).filter(x => x.po).length === 1, 'server: a Manager\'s payout row is refused');
  const rc = await Gp.evaluate(c => q6Rc(c, 'REC-0001', 500, 'Cash'), CODE);
  ok(/Received ₹500 by Cash from Raju Garage/.test(rc) && /Send receipt on WhatsApp/.test(rc), 'receipt: text ready + WhatsApp button');
  ok(await Gp.evaluate(() => { let u = ''; const o = extOpen; extOpen = x => { u = x; }; try { q6RcSend(); } finally { extOpen = o; } return /^https:\/\/wa\.me\/919876500012\?text=Bike%20Pharma/.test(u); }), 'receipt: WhatsApp opens on his number with the text');

  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 4).join(' | ') : ''));
} catch (e) { ok(false, 'crashed: ' + (e && e.stack || e)); }
finally { if (b) await b.close(); if (srv) srv.kill(); }
console.log(fails ? fails + ' FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
