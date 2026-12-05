// 28a (Sam 2026-12-06 00:47 IST: build the customer design he closed on 13 Nov, final v23 + the v24 cart bar, in the live app; the
// rest on top of 27a-27m, "Yahin banao" 01:00 IST). The server parts of the screens 27a had not built:
// 1. ratings: a customer rates a part of their own delivered app order (1 to 5 stars, a few chips, a short note). The part page shows
//    the ratings of Bike Pharma buyers only. 1 to 3 stars go on the shop's list so someone calls the customer (kv 'rev').
// 2. refer and earn: every customer gets a code and a link; a new customer who signs up with it is linked to them. Rs 200 goes into
//    the referrer's wallet 7 days after that friend's first app order of Rs 500 or more is delivered, when it was not cancelled and
//    no return or replace was asked for it (checked every hour). Once per new customer.
import { createHash } from 'node:crypto';
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const num = v => +v || 0;
const DAY = 864e5;
export const REF_BONUS = 200, REF_MIN = 500, REF_WAIT = 7;
export const RATE_CHIPS = ['Fits perfectly', 'Good quality', 'Fast delivery', 'Good price', 'Wrong part', 'Late delivery', 'Poor quality'];
const MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function cust28({ store, safeText, roleClass, link = 'https://bikepharma.com/app.html?ref=', log = console.log, now = Date.now }) {
  const stateVal = k => { const r = store.stateGet(k); return r ? JSON.parse(r.json) : undefined; };
  const accts = () => { const a = stateVal('accounts'); return isObj(a) ? a : {}; };
  const orders = () => { const o = stateVal('orders'); return Array.isArray(o) ? o.filter(isObj) : []; };
  const txt = (v, n) => safeText(String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, n);
  const short = n => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); return w.length ? w[0].slice(0, 20) + (w[1] ? ' ' + w[1][0].toUpperCase() : '') : 'Customer'; };
  const istDay = t => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
  const dm = t => { const d = new Date(t + 5.5 * 3600e3); return String(d.getUTCDate()).padStart(2, '0') + ' ' + MONS[d.getUTCMonth()]; };   // the wallet's own date form
  const isCust = u => !!u && u.role === 'customer';

  // ---------- 1. ratings ----------
  const revAll = () => store.kvAll('rev').filter(([, r]) => isObj(r));
  function rate(user, b) {
    if (!isCust(user)) return [403, { error: 'Only customers rate parts' }];
    const oid = String(b.oid || '').slice(0, 40), pid = String(b.pid || '').slice(0, 40), s = Math.round(num(b.s));
    if (!(s >= 1 && s <= 5)) return [400, { error: 'Pick 1 to 5 stars' }];
    const o = orders().find(x => String(x.id) === oid && x.mob === user.id);
    if (!o) return [404, { error: 'Order not found' }];
    if (o.st !== 'Delivered') return [409, { error: 'You can rate a part after it is delivered' }];
    if (!(Array.isArray(o.list) ? o.list : []).some(l => Array.isArray(l) && String(l[0]) === pid)) return [404, { error: 'This part is not in the order' }];
    const key = oid + '|' + pid, was = store.kvGet('rev', key);
    const c = [...new Set((Array.isArray(b.c) ? b.c : []).map(String))].filter(x => RATE_CHIPS.includes(x)).slice(0, 4);
    const r = { oid, pid, mob: user.id, n: short(user.name), s, c, t: txt(b.t, 200), at: istDay(now()), up: now(), ...(s <= 3 ? { low: 1, called: isObj(was) && was.low && was.called ? was.called : '' } : {}) };
    store.kvSet('rev', key, r);
    return [200, { ok: 1, s, low: s <= 3 ? 1 : 0 }];
  }
  // the part page: Bike Pharma buyers' ratings only (no name in full, no number)
  function forPart(pid) {
    const L = revAll().map(([, r]) => r).filter(r => r.pid === pid).sort((a, b) => num(b.up) - num(a.up));
    const dist = [0, 0, 0, 0, 0]; L.forEach(r => { dist[r.s - 1]++; });
    return { n: L.length, avg: L.length ? Math.round(L.reduce((a, r) => a + r.s, 0) / L.length * 10) / 10 : 0, dist, list: L.slice(0, 20).map(r => ({ n: r.n, s: r.s, c: r.c || [], t: r.t || '', at: r.at })) };
  }
  const mine = user => Object.fromEntries(revAll().filter(([, r]) => r.mob === user.id).map(([k, r]) => [k, { s: r.s, c: r.c || [], t: r.t || '' }]));
  // staff: the low ratings first, so someone calls the customer
  function staffList() {
    const A = accts();
    return revAll().map(([k, r]) => ({ k, oid: r.oid, pid: r.pid, mob: r.mob, name: isObj(A[r.mob]) ? String(A[r.mob].name || '') : '', s: r.s, c: r.c || [], t: r.t || '', at: r.at, up: r.up, low: r.low ? 1 : 0, called: r.called || '' }))
      .sort((a, b) => (b.low && !b.called) - (a.low && !a.called) || num(b.up) - num(a.up)).slice(0, 200);
  }
  function called(user, b) {
    const k = String(b.k || '').slice(0, 90), r = store.kvGet('rev', k);
    if (!isObj(r)) return [404, { error: 'Rating not found' }];
    store.kvSet('rev', k, { ...r, called: istDay(now()) + ' · ' + txt(user.name, 40) });
    return [200, { ok: 1 }];
  }

  // ---------- 2. refer and earn ----------
  // the code: first name + 4 digits worked out from the number (not the number's own digits: the code is shared on WhatsApp)
  function codeOf(mob, name) {
    const have = store.kvGet('rmob', mob); if (typeof have === 'string' && have) return have;
    const base = (String(name || '').trim().split(/\s+/)[0] || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'BP';
    const dg = String(parseInt(createHash('sha256').update('bp-ref|' + mob).digest('hex').slice(0, 8), 16) % 9000 + 1000);
    let c = base + dg, i = 0;
    while (store.kvGet('rcode', c) && store.kvGet('rcode', c) !== mob) c = base + dg + 'ABCDEFGHJKLMNPQRSTUVWXYZ'[i++ % 24] + (i > 24 ? i : '');
    store.kvSet('rcode', c, mob); store.kvSet('rmob', mob, c); return c;
  }
  // a new customer's signup code, kept on their account as the code (not the referrer's number, which the friend's app would see), or ''
  function refFor(code, newMob) {
    const c = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20); if (!c) return '';
    const mob = store.kvGet('rcode', c); if (typeof mob !== 'string' || !mob || mob === newMob) return '';
    const a = accts()[mob]; return isObj(a) && a.role === 'customer' && a.status !== 'pending' ? c : '';
  }
  // the friend's order that earns the bonus: the earliest delivered app order of Rs 500 or more with no return / replace asked
  function earner(mob, O, R) {
    const asked = new Set((Array.isArray(R) ? R : []).filter(r => isObj(r) && r.st !== 'Rejected').map(r => String(r.ref)));
    return O.filter(o => o.mob === mob && o.st === 'Delivered' && num(o.amt) >= REF_MIN && num(o.doneAt) > 0 && !asked.has(String(o.id))).sort((a, b) => num(a.doneAt) - num(b.doneAt))[0] || null;
  }
  function refCheck() {
    try {
      const A = accts(), O = orders(), R = stateVal('rreq'); let cwl = null, n = 0;
      for (const [mob, a] of Object.entries(A)) {
        if (!isObj(a) || a.role !== 'customer' || !a.ref || a.refPaid) continue;
        const rm = store.kvGet('rcode', String(a.ref)), ra = typeof rm === 'string' ? A[rm] : null; if (!isObj(ra) || ra.role !== 'customer' || rm === mob) continue;
        const o = earner(mob, O, R); if (!o || now() < num(o.doneAt) + REF_WAIT * DAY) continue;
        if (!cwl) { const c = stateVal('cwl'); cwl = isObj(c) ? c : {}; }
        cwl[rm] = [...(Array.isArray(cwl[rm]) ? cwl[rm] : []), { d: dm(now()), t: 'Referral · ' + short(a.name), cr: REF_BONUS }];
        A[mob] = { ...a, refPaid: istDay(now()), refOid: String(o.id) }; n++;
      }
      if (n) { store.write({ accounts: JSON.stringify(A), cwl: JSON.stringify(cwl) }); log(new Date().toISOString(), 'refer and earn: ' + n + ' bonus' + (n === 1 ? '' : 'es') + ' added'); }
      return n;
    } catch (e) { log(new Date().toISOString(), 'refer and earn check failed', e.message); return 0; }
  }
  function refView(user) {
    if (!isCust(user)) return [403, { error: 'Only customers refer friends' }];
    const A = accts(), O = orders(), R = stateVal('rreq'), code = codeOf(user.id, user.name);
    const friends = Object.entries(A).filter(([m, a]) => isObj(a) && a.role === 'customer' && a.ref === code && m !== user.id).map(([m, a]) => {
      const f = { n: short(a.name), joined: String(a.joined || '') };
      if (a.refPaid) return { ...f, st: 'paid', on: a.refPaid };
      const o = earner(m, O, R); if (o) return { ...f, st: 'wait', on: istDay(num(o.doneAt) + REF_WAIT * DAY), dl: istDay(num(o.doneAt)) };
      if (O.some(x => x.mob === m && num(x.amt) >= REF_MIN && !['Delivered', 'Cancelled'].includes(x.st))) return { ...f, st: 'way' };
      return { ...f, st: 'none' };
    });
    return [200, { code, link: link + code, bonus: REF_BONUS, min: REF_MIN, wait: REF_WAIT, friends }];
  }

  return { rate, forPart, mine, staffList, called, codeOf, refFor, refCheck, refView };
}
