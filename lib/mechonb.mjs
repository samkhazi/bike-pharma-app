// 25a (Sam 2026-12-04 18:16 IST, voice, thread "Bike Pharma full app design"; plan "haa" 18:23 IST, Figma page "Mechanic onboarding (4 Dec)"
// "haan" + "start" 18:52 IST): staff onboard a wholesale mechanic from the app (Play Store, iPhone and browser).
//  - Branch Bike Pharma (Ranebennur): the mechanic's login is made here at once, with the next BP-MECH code, the same way their first bill
//    makes it (lib/merge.mjs mechLogins). A registered customer number becomes a mechanic; a staff number never does. The Verified badge
//    still comes only from purchases.
//  - Branch Bike Surgeon: nothing is made here. The details go to the Bike Surgeon panel (panel.bikesurgeon.online, its Mechanic onboarding
//    list), signed with this server's own Ed25519 key: X-BP-Ts = Unix seconds, X-BP-Sig = base64 signature of `${ts}.${raw body}`. The
//    private key is only in data/bp-mech-onboard.key (made on the first start, never in git or a backup); the panel reads the public key
//    from /.well-known/bp-mech-onboard.pub. When the panel can't be reached the send is tried again by itself: after 1, 5 and 15 minutes,
//    then every 30 minutes, for 3 days. The panel's refusals (400, 401, 405, 413, or {ok: false}) carry its plain sentence: shown, not
//    tried again. Any other answer is tried again, a 404 too (the panel before its update has no such address: its chatbot says 404).
// Every onboarding is a row of the state key 'monb' (newest first). Staff apps read it through the normal sync; only this file writes it
// (lib/merge.mjs SERVER_ONLY). Manager and Admin have the option; the Admin switches it on for any other staff (staffOpts[login].monb).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const MONB_URL = 'https://panel.bikesurgeon.online/__pub/mech-onboard';
export const MONB_ROLES = ['manager', 'admin'];
const GIVE_UP = 3 * 864e5, KEEP = 5000;
const REFUSED = [400, 401, 405, 413];   // the panel's own "no" (its front door, bike-surgeon-erp/front-door/server/mechob.js); 5xx, 404 and the rest = try again
const MOB = /^[6-9]\d{9}$/, GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/, MECH_CODE = /^BP-MECH-(\d{4})$/;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fmtMob = m => m.slice(0, 5) + ' ' + m.slice(5);
const day = iso => { try { return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }); } catch { return ''; } };

// who may onboard: Manager and Admin by default; the Admin's per-staff switch (staffOpts) turns it on or off for one login
export function monbAllowed(user, staffOpts) {
  if (!user || !user.id || user.role === 'catalogue') return false;
  if (user.role === 'admin') return true;
  if (!['billing', 'sales', 'manager', 'inventory', 'accountant'].includes(user.role)) return false;
  const v = isObj(staffOpts) && isObj(staffOpts[user.id]) ? staffOpts[user.id].monb : undefined;
  return typeof v === 'boolean' ? v : MONB_ROLES.includes(user.role);
}

export function mechOnboard({ store, dataDir, rootDir, env = process.env, today, safeText, staffRoles, log = console.log, now = Date.now, fetchFn = (u, o) => fetch(u, o) }) {
  const URL_ = String(env.MECH_ONB_URL || MONB_URL);
  // tried again after 1, 5 and 15 minutes, then every 30 minutes (MECH_ONB_RETRY = other waits in ms, for tests; the last one repeats)
  const RW = String(env.MECH_ONB_RETRY || '60000,300000,900000,1800000').split(',').map(Number).filter(x => x > 0), wait = n => RW[Math.min(n, RW.length) - 1] || 1800e3, GIVE = +env.MECH_ONB_GIVEUP || GIVE_UP;
  const stateVal = k => { const r = store.stateGet(k); return r ? JSON.parse(r.json) : undefined; };
  const rows = () => { const v = stateVal('monb'); return Array.isArray(v) ? v.filter(isObj) : []; };
  const txt = (v, n) => safeText(String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n);

  // ---- the signing key: made once, kept in data/; the public half is also written to the site folder for nginx (/.well-known/)
  const KEY_FILE = path.join(dataDir, 'bp-mech-onboard.key'), PUB_FILE = path.join(rootDir, '.well-known', 'bp-mech-onboard.pub');
  let K = null;
  function keys() {
    if (K) return K;
    let priv = null;
    try { priv = crypto.createPrivateKey(fs.readFileSync(KEY_FILE, 'utf8')); if (priv.asymmetricKeyType !== 'ed25519') priv = null; } catch { priv = null; }
    if (!priv) {
      if (fs.existsSync(KEY_FILE)) log(new Date().toISOString(), 'mechanic onboarding: ' + KEY_FILE + ' is not an Ed25519 key, a new key is made');
      priv = crypto.generateKeyPairSync('ed25519').privateKey;
      fs.writeFileSync(KEY_FILE, priv.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
      try { fs.chmodSync(KEY_FILE, 0o600); } catch {}
      log(new Date().toISOString(), 'mechanic onboarding: new signing key made (' + KEY_FILE + ')');
    }
    const pub = crypto.createPublicKey(priv).export({ type: 'spki', format: 'pem' });
    K = { priv, pub };
    try { let old = ''; try { old = fs.readFileSync(PUB_FILE, 'utf8'); } catch {} if (old !== pub) { fs.mkdirSync(path.dirname(PUB_FILE), { recursive: true }); fs.writeFileSync(PUB_FILE, pub); } }
    catch (e) { log(new Date().toISOString(), 'mechanic onboarding: could not write ' + PUB_FILE + ' (the server still answers that address): ' + e.message); }
    return K;
  }
  const sign = (ts, raw) => crypto.sign(null, Buffer.from(ts + '.' + raw, 'utf8'), keys().priv).toString('base64');

  // ---- the onboarding log
  function nextId() {
    let n = +(store.kvGet('meta', 'monbN') || 0);
    for (const r of rows()) { const m = /^BPMO-(\d+)$/.exec(r.id || ''); if (m && +m[1] > n) n = +m[1]; }
    store.kvSet('meta', 'monbN', n + 1);
    return 'BPMO-' + (n + 1);
  }
  // one row changed by id on the newest log (another onboarding may have been saved while the panel answered)
  function patchRow(id, patch, onlyIf) {
    const L = rows(), i = L.findIndex(r => r.id === id); if (i < 0) return null;
    if (onlyIf && !onlyIf(L[i])) return L[i];
    const r = { ...L[i], ...patch }; for (const k of Object.keys(r)) if (r[k] === undefined) delete r[k];
    L[i] = r; store.write({ monb: JSON.stringify(L) }); return r;
  }
  const byWord = r => (r.by && r.by.n ? String(r.by.n).split(' ')[0] : 'staff') + ' on ' + day(r.at);

  // ---- the form
  function clean(b) {
    b = isObj(b) ? b : {};
    const br = b.br === 'bp' || b.br === 'bs' ? b.br : '';
    let mob = String(b.mobile || '').replace(/\D/g, ''); if (mob.length > 10 && /^(91|0)/.test(mob)) mob = mob.slice(-10);
    const gst = String(b.gstin || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const num = (v, lim) => { const x = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? +v : NaN; return Number.isFinite(x) && Math.abs(x) <= lim ? Math.round(x * 1e6) / 1e6 : null; };
    let lat = num(b.lat, 90), lng = num(b.lng, 180); if (lat === null || lng === null || (lat === 0 && lng === 0)) lat = lng = null;
    const m = { n: txt(b.name, 60), mob, g: txt(b.garage, 80), a: txt(b.area, 80), ad: txt(b.address, 200), gst, lat, lng };
    const err = !br ? 'Pick the branch: Bike Pharma or Bike Surgeon.'
      : !MOB.test(mob) ? 'Enter a valid 10-digit mobile number.'
      : m.n.length < 2 ? 'Enter the mechanic’s name.'
      : m.g.length < 2 ? 'Enter the garage name.'
      : m.a.length < 2 ? 'Enter the area.'
      : gst && !GSTIN.test(gst) ? 'GSTIN should be 15 letters and numbers, like 29ABCDE1234F1Z5.' : '';
    return { br, m, err };
  }
  // who already has this number (the form shows it): a staff login, a Bike Pharma mechanic, or a Bike Surgeon send of ours
  function taken(br, mob) {
    const acc = stateVal('accounts') || {}, a = isObj(acc[mob]) ? acc[mob] : null;
    if (a && (staffRoles.includes(a.role) || a.role === 'admin' || a.role === 'catalogue')) return fmtMob(mob) + ' is a staff login (' + txt(a.name, 60) + (a.label ? ', ' + txt(a.label, 30) : '') + '). A staff number can’t be a mechanic.';
    if (br === 'bp' && a && a.role === 'mechanic' && a.code && a.status !== 'pending') {
      const r = rows().find(x => x.br === 'bp' && x.m && x.m.mob === mob);
      return fmtMob(mob) + ' is already a Bike Pharma mechanic: ' + txt(a.name, 60) + (a.shop && a.shop !== a.name ? ', ' + txt(a.shop, 80) : '') + ' (' + txt(a.code, 20) + ')' + (r ? ', onboarded by ' + byWord(r) : '') + '.';
    }
    if (br === 'bs') {
      const r = rows().find(x => x.br === 'bs' && x.m && x.m.mob === mob && x.ps !== 'error');
      if (r) return fmtMob(mob) + ' is already sent to the Bike Surgeon panel: ' + r.m.n + (r.m.g ? ', ' + r.m.g : '') + ', by ' + byWord(r) + '.';
    }
    return '';
  }

  // Bike Pharma: the mechanic's login, like their first bill makes it (a pending or customer account of the number becomes the mechanic)
  function bpAccount(m, id) {
    const acc = { ...(stateVal('accounts') || {}) }, a = isObj(acc[m.mob]) ? acc[m.mob] : null;
    const used = new Set(Object.values(acc).map(x => isObj(x) ? x.code : null).filter(Boolean));
    let code = a && a.role === 'mechanic' && MECH_CODE.test(a.code || '') ? a.code : '';
    if (!code) { let n = 2000; for (const c of used) { const x = MECH_CODE.exec(c); if (x && +x[1] > n) n = +x[1]; } code = 'BP-MECH-' + (n + 1); }
    acc[m.mob] = { ...(a || {}), role: 'mechanic', name: m.n, label: 'Mechanic', sub: m.g + ' · ' + code, shop: m.g, area: m.a, gst: m.gst, ...(m.ad ? { addr: m.ad } : {}), code, status: 'active', joined: (a && a.joined) || today(), onb: id };
    return { acc, code, was: a ? a.role + (a.status === 'pending' ? ' (pending)' : '') : '' };
  }

  // ---- 25c (Sam 2026-12-05 10:23 IST "ek mechanic onboard kar do, test OTP bana do"): one test mechanic to show the mechanic app.
  // Made at start when missing, as a Bike Pharma onboarding by "Test login" (the app leaves it out of the counts). Number: TEST_MECH_PHONE,
  // else the first of 9000000002-9000000009 that no real login has ("off" = none). Its OTP is fixed, made once on this server (never in
  // git) and no SMS goes out; Admin and Manager read it on the test row in Mechanic onboarding. Deleted by the Admin = not made again.
  const TM_ENV = String(env.TEST_MECH_PHONE || '').trim();
  const testRow = () => rows().find(r => r.test === 1 && isObj(r.m) && MOB.test(r.m.mob || ''));
  function testOtp() {
    let o = String(store.kvGet('meta', 'testMechOtp') || '');
    if (!/^\d{6}$/.test(o)) { o = String(crypto.randomInt(0, 1e6)).padStart(6, '0'); store.kvSet('meta', 'testMechOtp', o); }
    return o;
  }
  const isTestAcc = a => isObj(a) && a.role === 'mechanic' && a.test === 1;
  function testMech() {
    if (/^(off|no|0|false)$/i.test(TM_ENV)) return null;
    const acc = stateVal('accounts') || {}, r0 = testRow(), otp = testOtp();
    if (r0) {   // made before: keep it, or leave it gone when the Admin deleted it (or a real login took the number)
      if (!isTestAcc(acc[r0.m.mob])) return null;
      if (r0.otp !== otp) patchRow(r0.id, { otp });
      return { mob: r0.m.mob, code: acc[r0.m.mob].code };
    }
    const cands = MOB.test(TM_ENV) ? [TM_ENV] : [2, 3, 4, 5, 6, 7, 8, 9].map(n => '900000000' + n);
    const mob = cands.find(x => !acc[x] || isTestAcc(acc[x]));
    if (!mob) { log(new Date().toISOString(), 'test mechanic: not made, ' + cands.join(', ') + ' already belong to real logins (set TEST_MECH_PHONE)'); return null; }
    const m = { n: 'Test Mechanic', mob, g: 'Bike Pharma Test Garage', a: 'Ranebennur', ad: '', gst: '', lat: null, lng: null };
    const row = { id: nextId(), at: new Date(now()).toISOString(), br: 'bp', by: { id: '', n: 'Test login', sid: '', r: 'Test' }, m, test: 1, otp };
    let acc2 = null;
    if (isTestAcc(acc[mob])) row.code = acc[mob].code;
    else { const A = bpAccount(m, row.id); A.acc[mob].test = 1; row.code = A.code; acc2 = A.acc; }
    store.write({ ...(acc2 ? { accounts: JSON.stringify(acc2) } : {}), monb: JSON.stringify([row, ...rows()].slice(0, KEEP)) });
    log(new Date().toISOString(), 'test mechanic made', row.id, row.code, mob.slice(0, 2) + '******' + mob.slice(-2), '(OTP on its row in Mechanic onboarding)');
    return { mob, code: row.code };
  }
  // the OTP route asks: this number's fixed test OTP, or null (only the test mechanic's own account, on the number of its row)
  function testLogin(id, a) { if (!isTestAcc(a)) return null; const r = testRow(); return r && r.m.mob === id ? testOtp() : null; }

  async function add(body, user) {
    const { br, m, err } = clean(body);
    if (err) return [200, { error: err }];
    const t = taken(br, m.mob); if (t) return [200, { error: t, taken: true }];
    const id = nextId(), row = { id, at: new Date(now()).toISOString(), br, by: { id: String(user.id), n: txt(user.name || user.id, 60), sid: txt(user.sid || '', 30), r: txt(user.label || user.role, 30) }, m };
    if (br === 'bp') {
      const A = bpAccount(m, id); row.code = A.code; if (A.was) row.was = A.was;
      store.write({ accounts: JSON.stringify(A.acc), monb: JSON.stringify([row, ...rows()].slice(0, KEEP)) });
      log(new Date().toISOString(), 'mechanic onboarded', id, 'Bike Pharma', A.code, m.mob.slice(0, 2) + '******' + m.mob.slice(-2), 'by', user.id);
      return [200, { ok: true, row }];
    }
    row.ps = 'wait';
    store.write({ monb: JSON.stringify([row, ...rows()].slice(0, KEEP)) });
    log(new Date().toISOString(), 'mechanic onboarded', id, 'Bike Surgeon', m.mob.slice(0, 2) + '******' + m.mob.slice(-2), 'by', user.id);
    await attempt(id, 8000);   // the first try at once, so the form can say whether the panel has it
    return [200, { ok: true, row: rows().find(r => r.id === id) || row }];
  }

  // "Try now" / "Send again" on a Bike Surgeon row that is waiting, was refused or gave up
  async function again(body, user) {
    const id = String((isObj(body) && body.id) || ''); const r = rows().find(x => x.id === id);
    if (!r || r.br !== 'bs') return [404, { error: 'This onboarding is not in the list.' }];
    if (r.ps === 'sent') return [200, { ok: true, row: r }];
    store.kvSet('monbq', id, { tries: 0, next: 0, since: now() });
    if (r.ps !== 'wait') patchRow(id, { ps: 'wait', err: undefined });
    log(new Date().toISOString(), 'mechanic onboarding sent again', id, 'by', user.id);
    await attempt(id, 8000);
    return [200, { ok: true, row: rows().find(x => x.id === id) }];
  }

  // ---- sending to the panel
  const busy = new Set();
  const payload = r => ({ id: r.id, at: r.at, by: { name: r.by.n, mobile: MOB.test(r.by.id) ? r.by.id : '' }, mech: { name: r.m.n, mobile: r.m.mob, garage: r.m.g, area: r.m.a, address: r.m.ad || '', gstin: r.m.gst || '', lat: r.m.lat ?? null, lng: r.m.lng ?? null, note: '' } });
  async function attempt(id, ms) {
    if (busy.has(id)) return; busy.add(id);
    try {
      const r = rows().find(x => x.id === id); if (!r || r.br !== 'bs' || r.ps !== 'wait') { store.kvDel('monbq', id); return; }
      const q = store.kvGet('monbq', id) || { tries: 0, next: 0, since: Date.parse(r.at) || now() };
      const raw = JSON.stringify(payload(r)), ts = String(Math.floor(now() / 1000));
      let code = 0, j = null, why = '';
      try {
        const res = await fetchFn(URL_, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-BP-Ts': ts, 'X-BP-Sig': sign(ts, raw), 'User-Agent': 'BikePharma-mech-onboard/1' }, body: raw, signal: AbortSignal.timeout(ms) });
        code = res.status; try { j = await res.json(); } catch { j = null; }
      } catch (e) { why = e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'no answer in ' + Math.round(ms / 1000) + ' s' : String((e && e.cause && e.cause.code) || (e && e.message) || e); }
      const still = x => x.ps === 'wait';
      if (code >= 200 && code < 300 && isObj(j) && j.ok === true) {
        store.kvDel('monbq', id);
        patchRow(id, { ps: 'sent', sent: new Date(now()).toISOString(), pid: j.panel_id == null ? '' : txt(j.panel_id, 40), pst: j.status === 'exists' ? 'exists' : 'added', pv: j.verified === true, err: undefined }, still);
        log(new Date().toISOString(), 'mechanic onboarding: panel has', id, j.status || '', j.panel_id || '');
        return;
      }
      if (REFUSED.includes(code) || (code >= 200 && code < 300 && isObj(j) && j.ok === false)) {
        store.kvDel('monbq', id);
        const msg = isObj(j) && j.error ? txt(j.error, 300) : 'The Bike Surgeon panel did not take it (' + code + ').';
        patchRow(id, { ps: 'error', err: msg, at2: new Date(now()).toISOString() }, still);
        log(new Date().toISOString(), 'mechanic onboarding: panel refused', id, code, msg);
        return;
      }
      q.tries = (+q.tries || 0) + 1; q.last = code ? 'answer ' + code : why || 'no answer';
      if (now() - (+q.since || 0) >= GIVE) {
        store.kvDel('monbq', id);
        patchRow(id, { ps: 'gave', err: 'The Bike Surgeon panel could not be reached for 3 days (' + q.last + ').', at2: new Date(now()).toISOString() }, still);
        log(new Date().toISOString(), 'mechanic onboarding: gave up', id, q.last);
        return;
      }
      q.next = now() + wait(q.tries); store.kvSet('monbq', id, q);
      if (q.tries === 1 || q.tries % 6 === 0) log(new Date().toISOString(), 'mechanic onboarding: panel not reached', id, q.last, 'try', q.tries);
    } finally { busy.delete(id); }
  }
  let ticking = false;
  async function tick() {
    if (ticking) return; ticking = true;
    try {
      const t = now(); let n = 0;
      for (const r of rows().filter(x => x.br === 'bs' && x.ps === 'wait').reverse()) {   // oldest first, 10 a round
        if (n >= 10) break; const q = store.kvGet('monbq', r.id); if (q && +q.next > t) continue;
        n++; await attempt(r.id, 15000);
      }
    } catch (e) { log(new Date().toISOString(), 'mechanic onboarding tick:', e.message); } finally { ticking = false; }
  }
  function start() {
    try { keys(); } catch (e) { log(new Date().toISOString(), 'mechanic onboarding: no signing key:', e.message); }
    try { testMech(); } catch (e) { log(new Date().toISOString(), 'test mechanic:', e.message); }
    setInterval(tick, +env.MECH_ONB_TICK || 20e3).unref();
  }

  return { add, again, tick, start, pub: () => keys().pub, rows, testMech, testLogin };
}
