// 26a (Sam 2026-12-05 11:14 IST "Sab 5", Figma page "Mechanic app (5 Dec)" OK'd 12:46 IST "haan start karo"):
// 1. customers find only Bike Pharma's own mechanics, by area, nearest first (Call, WhatsApp, Directions): GET /api/mechs
// 2. "Ask this mechanic": the customer sends bike + need; the mechanic accepts (then sees the number) or declines. An enquiry, not a
//    booking. Kept here on the server only (kv 'mreq'); the app shows a bell + badge (no WhatsApp sender on this server).
// 4. udhaar: a new mechanic starts at Rs 0. The mechanics already here keep the Rs 25,000 they had by default (written once, below).
// Also the garage profile the mechanic fills in (timings, phone for customers, address, up to 4 photos); the garage name, the brands
// (from his purchases) and the map pin (from onboarding) are set by Bike Pharma.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const num = v => +v || 0;
const MOB = /^[6-9]\d{9}$/;
const DAY = 864e5;
// the bike makers a garage "works on": the brands of the genuine parts he buys (an aftermarket maker is not a bike brand)
const BIKE_BRANDS = ['Honda', 'Hero', 'Bajaj', 'TVS', 'Yamaha', 'Suzuki', 'Royal Enfield', 'KTM', 'Mahindra', 'Piaggio', 'Jawa', 'Ather', 'Ola', 'Kawasaki', 'Harley-Davidson', 'Triumph', 'BMW', 'Benelli', 'Husqvarna'];
const BB = new Map(BIKE_BRANDS.map(b => [b.toLowerCase(), b]));
const NEED = ['Service', 'Repair', 'Fit parts', 'Other'];
const PH_NAME = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
const coord = (la, ln) => { const a = parseFloat(la), b = parseFloat(ln); return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180 && !(a === 0 && b === 0) ? [a, b] : null; };

export function mech26({ store, photoDir, photoKind, today, safeText, roleClass, review = null, log = console.log, now = Date.now }) {
  const stateVal = k => { const r = store.stateGet(k); return r ? JSON.parse(r.json) : undefined; };
  const txt = (v, n) => safeText(String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n);
  const accts = () => { const a = stateVal('accounts'); return isObj(a) ? a : {}; };
  const isStaff = u => roleClass(u) === 'staff';
  const seesTest = u => !!u && (isStaff(u) || (!!review && String(u.id) === review.id));
  const iso = t => new Date(t).toISOString();
  const istDay = t => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);

  // ---- 4. udhaar Rs 0 for new mechanics: once, the active mechanics without their own limit get the Rs 25,000 the app gave them by default
  function udhaarMove() {
    if (store.kvGet('meta', 'udh26')) return 0;
    const vo = { ...(isObj(stateVal('vOver')) ? stateVal('vOver') : {}) }; let n = 0;
    for (const a of Object.values(accts())) {
      if (!isObj(a) || a.role !== 'mechanic' || !a.code || a.status !== 'active' || a.test === 1 || vo[a.code] !== undefined) continue;
      vo[a.code] = { tier: 'Bronze', since: a.joined || today(), limit: 25000, kyc: 'Approved by Admin', old: 1 }; n++;
    }
    if (n) store.write({ vOver: JSON.stringify(vo) });
    store.kvSet('meta', 'udh26', { at: iso(now()), n });
    log(iso(now()), 'udhaar (26a): ' + n + ' mechanic(s) keep their Rs 25,000 limit; new mechanics start at Rs 0');
    return n;
  }

  // ---- garage profile (kv 'gprof', by mechanic code) and its photos (kept as sent in data/photos, so the backups keep them once)
  const prof = code => { const p = store.kvGet('gprof', code); return isObj(p) ? p : {}; };
  const accOfCode = code => { for (const [mob, a] of Object.entries(accts())) if (isObj(a) && a.role === 'mechanic' && a.code === code) return [mob, a]; return [null, null]; };
  const phUrl = n => '/api/gphoto/' + n;
  function profView(code, full) {
    const [mob, a] = accOfCode(code); if (!a) return null; const p = prof(code);
    return { code, n: txt(a.shop || a.name, 60), own: txt(a.name, 60), area: txt(a.area, 60), tm: p.tm || '', ph: p.ph || (full ? mob : ''), ad: p.ad || txt(a.addr || '', 160), photos: (p.photos || []).map(phUrl), at: p.at || '' };
  }
  function profSet(code, b, user) {
    const p = prof(code), out = { ...p };
    if ('tm' in b) out.tm = txt(b.tm, 60);
    if ('ph' in b) { const d = String(b.ph || '').replace(/\D/g, '').replace(/^91(?=\d{10}$)/, ''); if (d && !MOB.test(d)) return [400, { error: 'Phone for customers: a 10-digit mobile number' }]; out.ph = d; }
    if ('ad' in b) out.ad = txt(b.ad, 160);
    if ('photos' in b) {
      const L = (Array.isArray(b.photos) ? b.photos : []).map(x => String(x || '').replace(/^\/(?:api\/)?gphoto\//, '')).filter(x => PH_NAME.test(x));
      const okP = x => (p.photos || []).includes(x) || (store.kvGet('gphoto', x) || {}).code === code;
      if (L.length > 4) return [400, { error: 'Up to 4 photos' }];
      if (!L.every(okP)) return [400, { error: 'Photo not found. Add it again.' }];
      out.photos = [...new Set(L)];
    }
    out.at = iso(now()); out.by = String(user.id);
    store.kvSet('gprof', code, out); cache = null;
    return [200, { ok: true, p: profView(code, true) }];
  }
  async function photoUp(buf, user) {
    const kind = photoKind(buf); if (!kind) return [400, { error: 'Only JPG, PNG or WEBP photos' }];
    const name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.' + kind, file = path.join(photoDir, name);
    if (!fs.existsSync(file)) {
      fs.mkdirSync(photoDir, { recursive: true });
      const tmp = file + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
      try { fs.writeFileSync(tmp, buf); fs.renameSync(tmp, file); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
    }
    if (!store.kvGet('gphoto', name)) store.kvSet('gphoto', name, { code: user.code, at: iso(now()) });
    log(iso(now()), 'garage photo saved', name, buf.length, 'by', user.code);
    return [200, { url: phUrl(name) }];
  }
  // a garage photo is shown to logged-in users only, and only a photo a garage profile holds (product photos as taken stay staff only)
  function photoFile(name) {
    if (!PH_NAME.test(name) || !store.kvGet('gphoto', name)) return null;
    const f = path.join(photoDir, name); return fs.existsSync(f) ? f : null;
  }

  // ---- 1. the garages customers see: Bike Pharma's own mechanics that bought from the shop in the last 6 months
  let cache = null;
  function build() {
    const A = accts(), offL = new Set(stateVal('staffOff') || []), vo = isObj(stateVal('vOver')) ? stateVal('vOver') : {};
    const bills = (Array.isArray(stateVal('bills')) ? stateVal('bills') : []).filter(b => isObj(b) && b.kind === 'mech' && !b.cancel);
    const np = Array.isArray(stateVal('newProducts')) ? stateVal('newProducts') : [];
    const brandOf = new Map(np.filter(isObj).map(p => [String(p.id), BB.get(String(p.brand || '').trim().toLowerCase()) || '']));
    const pins = new Map(); for (const r of (Array.isArray(stateVal('monb')) ? stateVal('monb') : [])) { const c = isObj(r) && isObj(r.m) && r.br === 'bp' && r.m.mob && !pins.has(r.m.mob) ? coord(r.m.lat, r.m.lng) : null; if (c) pins.set(r.m.mob, c); }   // newest row first
    const byCode = new Map();
    for (const b of bills) { const k = String(b.p || ''); if (!byCode.has(k)) byCode.set(k, []); byCode.get(k).push(b); }
    const t6 = istDay(now() - 182 * DAY), t12 = istDay(now() - 365 * DAY), list = [];
    for (const [mob, a] of Object.entries(A)) {
      if (!isObj(a) || a.role !== 'mechanic' || !a.code || a.status !== 'active' || offL.has(mob)) continue;
      const v = vo[a.code]; if (isObj(v) && v.none) continue;
      const B = byCode.get(a.code) || [], b6 = B.filter(b => String(b.iso || '') >= t6);
      if (!b6.length && a.test !== 1) continue;
      const cnt = new Map(); for (const b of B) if (String(b.iso || '') >= t12) for (const it of Array.isArray(b.items) ? b.items : []) { const br = isObj(it) && brandOf.get(String(it.pid)); if (br) cnt.set(br, (cnt.get(br) || 0) + Math.max(1, num(it.q))); }
      const isos = B.map(b => String(b.iso || '')).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
      const p = prof(a.code), pin = coord(p.lat, p.lng) || pins.get(mob) || null, yr = (isos[0] || '').slice(0, 4) || (String(a.joined || '').match(/\d{4}/) || [''])[0];
      list.push({ code: a.code, n: txt(a.shop || a.name, 60), own: txt(a.name, 60), area: txt(a.area, 60) || 'Other', ad: p.ad || txt(a.addr || '', 160), ph: p.ph || mob, tm: p.tm || '',
        photos: (p.photos || []).map(phUrl), lat: pin ? pin[0] : null, lng: pin ? pin[1] : null, tier: isObj(v) && v.tier ? txt(v.tier, 20) : 'Bronze',
        br: [...cnt.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4).map(x => x[0]), since: yr,
        b6: b6.length, last: isos[isos.length - 1] || '', ...(a.test === 1 ? { test: 1 } : {}) });
    }
    return list.sort((x, y) => x.area.localeCompare(y.area) || x.n.localeCompare(y.n));
  }
  function garages(user) {
    if (!cache || now() - cache.t > 60e3) cache = { t: now(), v: build() };
    return seesTest(user) ? cache.v : cache.v.filter(g => !g.test);
  }

  // ---- 2. Ask this mechanic (kv 'mreq': id -> row). An enquiry only: no time, no booking.
  const reqs = () => store.kvAll('mreq').map(([, r]) => r).filter(isObj);
  const short = n => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length ? w[0] + (w[1] ? ' ' + w[1][0].toUpperCase() : '') : 'Customer'; };
  function prune() { const old = now() - 120 * DAY; for (const [k, r] of store.kvAll('mreq')) if (!isObj(r) || Date.parse(r.at) < old) store.kvDel('mreq', k); }
  function reqList(user) {
    const role = roleClass(user), L = reqs().sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (role === 'customer') {
      const G = new Map(garages(user).map(g => [g.code, g]));
      return { list: L.filter(r => r.cmob === user.id).slice(0, 60).map(r => { const g = G.get(r.code), acc = accOfCode(r.code)[1] || {};
        return { id: r.id, at: r.at, code: r.code, gn: g ? g.n : txt(acc.shop || acc.name || 'Garage', 60), ...(r.st === 'ok' && g ? { ph: g.ph } : {}), bike: r.bike, need: r.need, note: r.note, st: r.st, atOk: r.atOk || r.atNo || '' }; }) };
    }
    if (role === 'mechanic' && user.code) {
      const mine = L.filter(r => r.code === user.code).slice(0, 100);
      return { list: mine.map(r => ({ id: r.id, at: r.at, cn: r.st === 'ok' ? r.cn : short(r.cn), ...(r.st === 'ok' ? { mob: r.cmob } : {}), area: r.ca || '', bike: r.bike, need: r.need, note: r.note, st: r.st, atOk: r.atOk || r.atNo || '' })), n: mine.filter(r => r.st === 'new').length };
    }
    return { list: [] };
  }
  function reqAdd(b, user) {
    if (roleClass(user) !== 'customer') return [403, { error: 'Only a customer login can ask a mechanic' }];
    const code = String((b && b.code) || ''), g = garages(user).find(x => x.code === code);
    if (!g) return [404, { error: 'This garage is not on the Bike Pharma list now' }];
    const L = reqs(), mineOpen = L.filter(r => r.cmob === user.id && r.st === 'new');
    if (mineOpen.some(r => r.code === code)) return [409, { error: 'You already asked this mechanic. Wait for his answer.' }];
    if (mineOpen.length >= 5) return [429, { error: 'You have 5 requests waiting. Cancel one first.' }];
    const day = istDay(now()); if (L.filter(r => r.cmob === user.id && istDay(Date.parse(r.at)) === day).length >= 10) return [429, { error: 'Up to 10 requests a day' }];
    const need = NEED.includes(b.need) ? b.need : '', bk = isObj(b.bike) ? b.bike : {};
    if (!need) return [400, { error: 'Pick what you need' }];
    const bike = { b: txt(bk.b, 30), m: txt(bk.m, 60), r: txt(bk.r, 20).toUpperCase(), y: txt(bk.y, 4) };
    if (!bike.m) return [400, { error: 'Pick your bike' }];
    const id = 'RQ-' + crypto.randomBytes(5).toString('hex').toUpperCase();
    const r = { id, at: iso(now()), code, cmob: user.id, cn: txt(user.name, 60) || 'Customer', ca: txt(b.area, 40), bike, need, note: txt(b.note, 300), st: 'new' };
    prune(); store.kvSet('mreq', id, r);
    log(iso(now()), 'mechanic request', id, 'to', code);
    return [200, { ok: true, id }];
  }
  function reqAct(b, user) {
    const id = String((b && b.id) || ''), r = /^RQ-[A-F0-9]{10}$/.test(id) ? store.kvGet('mreq', id) : null, act = String((b && b.act) || '');
    if (!isObj(r)) return [404, { error: 'Request not found' }];
    const role = roleClass(user);
    if (role === 'mechanic' && user.code === r.code && (act === 'ok' || act === 'no')) {
      if (r.st !== 'new') return [409, { error: r.st === 'gone' ? 'The customer cancelled this request' : 'Already answered' }];
      r.st = act; r[act === 'ok' ? 'atOk' : 'atNo'] = iso(now());
    } else if (role === 'customer' && user.id === r.cmob && act === 'cancel') {
      if (r.st !== 'new') return [409, { error: 'The mechanic already answered' }];
      r.st = 'gone'; r.atNo = iso(now());
    } else return [403, { error: 'Not allowed' }];
    store.kvSet('mreq', id, r);
    return [200, { ok: true, st: r.st, ...(r.st === 'ok' && role === 'mechanic' ? { mob: r.cmob, cn: r.cn } : {}) }];
  }

  return { udhaarMove, garages, profView, profSet, photoUp, photoFile, reqList, reqAdd, reqAct, NEED, clear: () => { cache = null; } };
}
