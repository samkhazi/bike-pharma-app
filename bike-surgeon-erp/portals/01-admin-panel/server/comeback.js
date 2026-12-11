// Comebacks (Sam 11 Dec 2026, 7:53-8:26 PM IST, Figma "Comebacks (11 Dec)"): a vehicle back for a new job card within CB_DAYS
// of its last completed job card. Nobody marks or confirms anything (Sam 8:19 PM: "Sultan cannot do anything. Just he can see
// what happened"): the system reads the new job card's issues and lines against the last job card's, finds the repeat work by
// itself and takes a small part of the redo's cost off the incentives (8:00 PM: not a fine, nothing from the salary):
//   1 back       the same vehicle number had a job card completed on an earlier day, within CB_DAYS (new job cards from CB_FROM)
//   2 repeat     a new issue whose words fall in a group (oil, brake, chain...) of a line of the last job card (its labour, its
//                parts, its issues), or the same part / labour billed again; washing, accessories and accidents never count
//   3 who        a part of the matched group pushed for the last job card that the counter never gave (no Send to Saniya, not on
//                the bill, not collected, not "not available") -> 60% to that counter person, else 60% to the last mechanic;
//                20% to the advisor who made the last job card, 20% to the service manager
//   4 cost       the redo lines on the new job card (parts at MRP, labour at its price, even when the customer pays nothing),
//                else the matched lines of the last bill, else CB_MIN; at most CB_MAX a comeback
//   5 minus      Attendance takes the mechanic's share off First-time fix and the others' off their card total, never below ₹0
//   6 no match   no minus: the bike is listed under "No repeat found"
// Read by Attendance's incentives (billing.incentives), the Comebacks page (owners and the service manager, view only) and the
// Service floor's New job card (the last service card and the repeat check of the issues, from this machine only).
'use strict';
const billing = require('./billing');
let db = null;
try { db = require('./db'); } catch { /* the tests' copy without the panel */ }

const CB_FROM = '2026-12-01';            // counted from the month of this update (Sam's example bike came back this month)
const CB_DAYS = 15;                      // billing.js INC_BACK_DAYS, Attendance BS_BACK_DAYS
const CB_MAX = 2000, CB_MIN = 200;       // rupees a comeback
const SHARE = { fix: 60, adv: 20, mgr: 20 };

const S_ = v => String(v ?? '');
const iv = v => { const n = parseInt(S_(v), 10); return Number.isFinite(n) ? n : 0; };
const num = v => { const n = parseFloat(S_(v)); return Number.isFinite(n) ? n : 0; };
const r2 = n => Math.round(n * 100) / 100;
const trim = v => S_(v).replace(/\s+/g, ' ').trim();
const plate = v => S_(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
const okPlate = p => p.length >= 6 && /\d/.test(p) && /[A-Z]/.test(p);
const ymd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(S_(s)); return m ? `${m[1]}-${m[2]}-${m[3]}` : ''; };
const pad = n => String(n).padStart(2, '0');
const days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const norm = s => ' ' + S_(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
const isGs = n => /^\s*general\s+servic/i.test(S_(n));
// "THROTTLE CABLE REPLACEMENT(bike and scooty )" -> "Throttle cable replacement"; General Servicing (…) -> General Service
const nice = n => {
  if (isGs(n)) return 'General Service';
  let t = trim(S_(n).split('(')[0]) || trim(n);
  if (t === t.toUpperCase() && /[A-Z]{3}/.test(t)) t = t.charAt(0) + t.slice(1).toLowerCase();
  return t.slice(0, 80);
};
function jcDay(j) {                                                   // the job card's own day (billing.js incJcDay)
  let y = iv(j.yy); if (y > 0 && y < 100) y += 2000;
  const m = iv(j.mm), d = iv(j.dd);
  if (y >= 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) return `${y}-${pad(m)}-${pad(d)}`;
  const s = S_(j.created_at); let t = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (t) return `${t[1]}-${t[2]}-${t[3]}`;
  t = /^(\d{1,2})-(\d{1,2})-(\d{4})/.exec(s); return t ? `${t[3]}-${pad(t[2])}-${pad(t[1])}` : '';
}

/* ---------------- the words: which part of the bike a line or an issue is about ---------------- */
// [key, label, words, words taken out first (they belong to another group)]
const GROUPS = [
  ['oil', 'Engine oil', /\b(oils?|tel|teil|4t|\d{1,2} ?w ?\d{2}|motul|castrol|servo|gulf|veedol|liqui ?moly|mak|hp racer\w*|shell advance\w*)\b/,
    /\b(fork|front fork|suspension|shocker|shock|brake|chain|gear|stem|valve stem) oils?\b|\boils? seals?\b|\bseals? oils?\b/g],
  ['brake', 'Brakes', /\b(brakes?|breaks?|brek|braking|shoes?|shoo|disc|disk|desk|pads?|caliper|calliper|bleed\w*|master cylinder)\b/, /\b(brake|stop) lights?\b/g],
  ['suspension', 'Suspension', /\b(forks?|shocks?|shocker\w*|shockghor|suspension|absorber\w*|mono ?shock)\b/, null],
  ['chain', 'Chain and sprocket', /\b(chains?|sprockets?|chain ?lube)\b/, /\b(timing|timeing|cam) chains?\b/g],
  ['clutch', 'Clutch', /\b(clutch\w*)\b/, null],
  ['battery', 'Battery and self start', /\b(battery|batteries|batt|self|starter|start(?:ing)? motor)\b/, null],
  ['light', 'Lights, horn and wiring', /\b(lights?|headlights?|head ?lamps?|lamps?|indicators?|horns?|bulbs?|fuses?|wiring|electric\w*)\b/, null],
  ['tyre', 'Tyre and tube', /\b(tyres?|tires?|tubes?|puncture\w*|tubeless)\b/, null],
  ['bearing', 'Bearings and steering', /\b(bearings?|cone ?set|con ?set|steering)\b/, null],
  ['throttle', 'Throttle cable', /\b(throttle|accelerator|accelarator|accelerater|race cable|race wire)\b/, /\bthrottle body\b/g],
  ['speedo', 'Speedometer', /\b(speedo\w*|meter|meters|odometer|console)\b/, null],
  ['fuel', 'Fuel, pick-up and mileage', /\b(carb\w*|tuning|pick ?up|pickup|mileage|milage|average|fuel|petrol|throttle body|injector\w*|choke)\b/, null],
  ['airfilter', 'Air filter', /\b(air ?filters?|airfilter\w*)\b/, null],
  ['plug', 'Spark plug', /\b(spark ?plugs?|plugs?)\b/, null],
  ['gear', 'Gears', /\b(gears?|gear ?box|gearbox|neutral)\b/, /\b(speedo\w* (drive )?gears?|drive gears?)\b/g],
  ['belt', 'Belt and rollers', /\b(belts?|rollers?|variator|cvt)\b/, null],
  ['engine', 'Engine', /\b(engines?|tappet\w*|valves?|pistons?|bore|timing|timeing|cam ?shaft|cylinder|head ?gasket|head work|overheat\w*|heating|seiz\w*|knock\w*|crank\w*|smoke|smoking)\b/,
    /\bengine ?oils?\b|\bmaster cylinder\b/g],
  ['start', 'Starting', /\b(not starting|non starting|starting (problem|issue)|start (problem|issue|nahi|nhi)|hard start\w*|no start|not start\w*)\b/, null],
];
const LABEL = Object.fromEntries(GROUPS.map(g => [g[0], g[1]]));
const RELATED = { start: ['battery', 'plug', 'fuel'] };            // "not starting": the battery, the plug or the carburettor
const GS_COVERS = ['oil', 'airfilter', 'plug'];                       // what General Servicing changes or cleans (not its adjustments)
const EXCL = /\b(wash\w*|diesel|desiel|disel|polish\w*|teflon|coating|ceramic|accessor\w*|stickers?|sticking|paint\w*|modif\w*)\b/;
const ACC = /\b(accident\w*|fell|fallen|fall down|skid\w*|crash\w*|collision|collided|hit by|bend|bent)\b/;
const GENERIC = /^ (labour|lebour|labor|additional labour|extra labour|charges?|work ?shop|others?|work|service|servicing|petrol|petrol charges|wash|washing) $/;
const WHY = [
  ['Not done', /\b(not (done|put|changed|replaced|filled|fitted|installed|added|cleaned|checked|given|poured)|nahi (dala|dali|daala|kiya|lagaya|badla|badli)|nhi (dala|kiya|badla)|forgot\w*|without|did not|didnt|didn t|no oil|empty)\b/],
  ['Wrong part', /\b(wrong|galat)\b/],
  ['Damage', /\b(damage\w*|seiz\w*|broke\w*|burn\w*|crack\w*)\b/],
  ['Done badly', /\b(leak\w*|loose|dhila|tight|not proper\w*|improper\w*|wobbl\w*)\b/],
  ['Same problem again', /\b(again|still|same|phir|fir se|repeat\w*|wapas|not fixed|not solved|not ok)\b/],
];
function groupsOf(text) {
  const n = norm(text), out = [];
  for (const [k, , re, strip] of GROUPS) { const m = re.exec(strip ? n.replace(strip, ' ') : n); if (m) out.push({ k, w: m[0].trim() }); }
  return out;
}
const lineGroups = l => (l.gs ? GS_COVERS.map(k => ({ k, w: 'general service' })) : EXCL.test(norm(l.raw || l.name)) || ACC.test(norm(l.raw || l.name)) ? [] : groupsOf(l.raw || l.name));
function whyOf(t) { const n = norm(t); for (const [why, re] of WHY) { const m = re.exec(n); if (m) return { why, w: m[0].trim() }; } return { why: 'Same problem again', w: '' }; }
// the issues of a job card: "1. Oil leak — Remark: …\r\n2. …" (the New job card) or free text "Brake noise, clutch hard"
function issuesOf(j) {
  let t = S_(j.issue_text).trim();
  if (!t) { const r = S_(j.issue_reported); if (!/^\s*(CC:|SELECTED LABOURS)/i.test(r)) t = r.replace(/^\s*CUSTOMER COMPLAINT:\s*/i, '').split(/\n\s*\n|\bCC:|SELECTED LABOURS/i)[0]; }
  return issueList(t);
}
const issueList = t => S_(t).split(/\r?\n|[,;]|\s\|\s/).map(x => trim(x.replace(/^\s*\d+\s*[.)]\s*/, '').replace(/\s+[—-]+\s*remark:\s*/i, ' · '))).filter(x => x.length >= 2).slice(0, 30);
// the reading of one issue: accident / washing (never counted), its groups and the reason words
function readIssue(t) {
  const n = norm(t), g = groupsOf(t);
  if (ACC.test(n)) return { t, g: [], skip: 'accident' };
  if (!g.length) return { t, g, skip: EXCL.test(n) ? 'washing' : 'none' };
  return { t, g, ...whyOf(t) };
}

/* ---------------- the data of a job card ---------------- */
function linesOf(id, X) {
  const L = [];
  for (const r of X.labs.get(id) || []) {
    const raw = trim(r.labour_name); if (!raw) continue;
    L.push({ kind: 'labour', raw, name: nice(raw), amount: r2(num(r.labour_price)), gs: isGs(raw) });
  }
  for (const b of X.bills.get(id) || []) for (const p of b.parts || []) {
    const name = trim(p.name); if (!name) continue;
    L.push({ kind: 'part', raw: name, name: name.slice(0, 80), amount: r2(num(p.gross) > 0 ? num(p.gross) : num(p.total)), qty: iv(p.qty), pid: iv(p.product_id), item: iv(p.item_id), pn: plate(p.part_no) });
  }
  for (const l of L) { l.g = lineGroups(l); l.x = !l.gs && !l.g.length && (EXCL.test(norm(l.raw)) || ACC.test(norm(l.raw))); }
  return L;
}
const issueLines = j => issuesOf(j).map(t => ({ kind: 'issue', raw: t, name: t.slice(0, 120), amount: 0, g: ACC.test(norm(t)) ? [] : groupsOf(t) }));
// the parts pushed for these job cards (admin SQLite, billwrite.js prf_*): jc -> [{ req, it }]
function trailOf(ids) {
  const out = new Map();
  ids = [...new Set(ids)].filter(n => n > 0);
  if (!db || !ids.length) return out;
  try {
    for (let i = 0; i < ids.length; i += 400) {
      const part = ids.slice(i, i + 400), reqs = db.all(`SELECT * FROM prf_req WHERE jc IN (${part.map(() => '?').join(',')})`, ...part);
      if (!reqs.length) continue;
      const items = db.all(`SELECT * FROM prf_item WHERE rid IN (${reqs.map(() => '?').join(',')})`, ...reqs.map(r => r.id)), byR = new Map();
      for (const it of items) { if (!byR.has(it.rid)) byR.set(it.rid, []); byR.get(it.rid).push(it); }
      for (const r of reqs) for (const it of byR.get(r.id) || []) { const k = iv(r.jc); if (!out.has(k)) out.set(k, []); out.get(k).push({ req: r, it }); }
    }
  } catch { /* no parts requests on this panel yet */ }
  return out;
}
const tm = s => S_(s).slice(0, 16);
// one pushed part: what happened to it at the counter
function trailRow({ req, it }) {
  const given = !!(it.san_at || req.pick_at || it.add_line || it.rd_at || it.gv_at), na = !!(it.nf_at || it.nis_at);
  const who = trim(req.att_by) || trim(it.san1_by) || trim(it.san_by);
  return { part: trim(it.name).slice(0, 80), q: iv(it.q) || 1, ctr: iv(req.ctr), pushed: tm(req.pushed), att: req.att_at ? { at: tm(req.att_at), by: trim(req.att_by) } : null,
    san: it.san_at ? { at: tm(it.san_at), by: trim(it.san_by) } : null, bill: it.add_at ? { at: tm(it.add_at), by: trim(it.add_by) } : null,
    pick: req.pick_at ? { at: tm(req.pick_at), by: trim(req.pick_by) } : null, na: na ? (trim(it.nf_why) || 'Not available') : '', given, check: iv(req.chk) === 1,
    fault: !given && !na && iv(req.gone) !== 1 && !req.cl_at && iv(req.chk) !== 1, who, line: iv(it.add_line), pid: iv(it.add_pid), g: groupsOf(it.name) };
}

/* ---------------- all comebacks (new job cards from CB_FROM) ---------------- */
function base(S) {
  const m = S.memo, c = m && m.get('cb:base');
  if (c) return c;
  const X = base0(S);
  if (m) m.set('cb:base', X);
  return X;
}
function base0(S) {
  const T = S.T.bs || {};
  const mech = new Map((T.mechanic || []).map(m => [iv(m.id), trim(m.name) || trim(m.mechanic_name) || `Mechanic ${iv(m.id)}`]));
  const advN = new Map((T.service_adviser || []).map(a => [iv(a.id), trim(a.name)]));
  const jcs = new Map(), byKey = new Map();
  for (const j of T.job_card || []) {
    const id = iv(j.id); if (id <= 0) continue;
    const st = trim(j.status).toUpperCase(), day = jcDay(j), cAt = ymd(j.completed_at);
    const done = st.startsWith('COMPLETED') || (st === 'STREAM_STOPPED' && !!cAt), key = plate(j.vehicle_number);
    const o = { id, j, st, day, done, cday: done ? (cAt || day) : '', key };
    jcs.set(id, o);
    if (okPlate(key) && day) { if (!byKey.has(key)) byKey.set(key, []); byKey.get(key).push(o); }
  }
  const bills = new Map(), labs = new Map();
  for (const b of S.bs instanceof Map ? S.bs.values() : []) if (iv(b.job_card_id) > 0) { const k = iv(b.job_card_id); if (!bills.has(k)) bills.set(k, []); bills.get(k).push(b); }
  for (const r of T.job_labour_items || []) { const k = iv(r.job_card_id); if (!labs.has(k)) labs.set(k, []); labs.get(k).push(r); }
  const advOf = j => { const a = iv(j.created_by); return { id: a, name: (a > 0 && advN.get(a)) || trim(j.created_by_name) || (a > 0 ? `Advisor ${a}` : '—') }; };
  const mechOf = j => { const m = iv(j.mechanic_id); return { id: m, name: m > 0 ? (mech.get(m) || `Mechanic ${m}`) : '' }; };
  return { T, jcs, byKey, bills, labs, advOf, mechOf };
}
// the last job card of the vehicle completed on a day before `day` (not `not`)
function lastOf(X, key, day, not) {
  let best = null;
  for (const o of X.byKey.get(key) || []) {
    if (!o.done || !o.cday || o.id === not || !(o.cday < day)) continue;
    if (!best || o.cday > best.cday || (o.cday === best.cday && o.id > best.id)) best = o;
  }
  return best;
}
function oldCard(X, o) {
  const j = o.j, b = (X.bills.get(o.id) || [])[0] || null;
  return { jc: o.id, made: o.day, done: o.cday, at: S_(j.completed_at).slice(0, 16), mech: X.mechOf(j), adv: X.advOf(j), km: iv(j.odo_reading),
    model: trim([j.make, j.model].filter(x => trim(x)).join(' ')).slice(0, 40), inv: b ? { no: S_(b.invoice_no), amount: r2(num(b.net_payable)), paid: !!b.paid } : null };
}
// the repeat work of new issues (and the new job card's lines) against the last job card
function judge(X, old, issues, newLines, trail) {
  const oldL = [...linesOf(old.id, X), ...issueLines(old.j)], hits = [], keys = new Set();
  for (const r of issues.map(readIssue)) {
    if (r.skip) continue;
    const want = new Set(r.g.flatMap(g => [g.k, ...(RELATED[g.k] || [])]));
    const lines = oldL.filter(l => l.g.some(g => want.has(g.k)));
    if (!lines.length) continue;
    const real = lines.filter(l => l.kind !== 'issue'), use = real.length ? real : lines;
    const g = r.g.find(x => use.some(l => l.g.some(y => y.k === x.k || (RELATED[x.k] || []).includes(y.k)))) || r.g[0];
    for (const l of use) for (const y of l.g) if (want.has(y.k)) keys.add(y.k);
    hits.push({ by: 'issue', issue: r.t, words: [g.w, r.w].filter(Boolean), group: g.k, label: LABEL[g.k], why: r.why, lines: use.slice(0, 4).map(l => ({ kind: l.kind, name: l.name, amount: l.amount })), _l: use });
  }
  const same = [], acc = issues.some(t => ACC.test(norm(t)));        // an accident on the new job card: its parts and labour are the accident's
  for (const l of acc ? [] : newLines) {                            // the same part / labour billed again (no words needed)
    if (l.gs || l.x) continue;
    const o = oldL.find(x => x.kind === l.kind && (l.kind === 'part' ? l.pid > 0 && x.pid === l.pid : !GENERIC.test(norm(l.raw)) && norm(x.raw) === norm(l.raw)));
    if (!o) continue;
    same.push(l);
    for (const y of o.g) keys.add(y.k);
    if (hits.some(h => h._l.includes(o))) continue;
    const g = o.g[0];
    hits.push({ by: 'again', issue: '', words: [], group: g ? g.k : '', label: g ? LABEL[g.k] : nice(o.raw), why: 'Billed again', lines: [{ kind: o.kind, name: o.name, amount: o.amount }], _l: [o] });
  }
  // who: a part of these groups pushed for the last job card and never given by the counter
  const lineIds = new Set(hits.flatMap(h => h._l.filter(l => l.kind === 'part').map(l => l.item))), pids = new Set(hits.flatMap(h => h._l.filter(l => l.kind === 'part').map(l => l.pid)).filter(Boolean));
  const tr = (trail || []).map(trailRow), mine = tr.filter(t => (t.line && lineIds.has(t.line)) || (t.pid && pids.has(t.pid)) || t.g.some(g => keys.has(g.k)));
  return { hits, keys, same, oldL, trail: mine, fault: mine.find(t => t.fault) || null };
}
function costOf(J, newLines) {
  if (!J.hits.length) return { lines: [], total: 0, from: '' };
  const pick = newLines.filter(l => !l.gs && !l.x && (J.same.includes(l) || l.g.some(g => J.keys.has(g.k))));
  let lines = pick.filter(l => l.amount > 0).map(l => ({ kind: l.kind, name: l.name, amount: l.amount, from: 'new' })), from = 'new';
  if (!lines.length) {
    lines = [...new Set(J.hits.flatMap(h => h._l))].filter(l => l.kind !== 'issue' && !l.gs && l.amount > 0).map(l => ({ kind: l.kind, name: l.name, amount: l.amount, from: 'old' }));
    from = 'old';
  }
  let total = r2(lines.reduce((a, l) => a + l.amount, 0));
  if (total <= 0) { total = CB_MIN; from = 'min'; lines = []; }
  const capped = total > CB_MAX;
  return { lines: lines.slice(0, 12), sum: total, total: Math.round(Math.min(CB_MAX, total)), capped, from };
}
function build(S) {
  const X = base(S), out = [], list = [];
  for (const o of X.jcs.values()) {
    if (!o.day || o.day < CB_FROM || !okPlate(o.key)) continue;
    const p = lastOf(X, o.key, o.day, o.id);
    if (p && days(p.cday, o.day) <= CB_DAYS) list.push([o, p]);
  }
  const trails = trailOf(list.map(([, p]) => p.id));
  for (const [o, p] of list) {
    const j = o.j, newLines = linesOf(o.id, X), J = judge(X, p, issuesOf(j), newLines, trails.get(p.id)), old = oldCard(X, p), cost = costOf(J, newLines);
    const f = J.fault, fix = !J.hits.length ? { kind: '', id: 0, name: '' }
      : f ? { kind: 'counter', id: 0, name: f.who || (f.ctr ? `Counter ${f.ctr}` : 'The counter'), ctr: f.ctr, part: f.part }
      : old.mech.id > 0 ? { kind: 'mechanic', id: old.mech.id, name: old.mech.name } : { kind: '', id: 0, name: '' };
    const t = cost.total, fx = Math.round(t * SHARE.fix / 100), ad = Math.round(t * SHARE.adv / 100), mg = t - Math.round(t * SHARE.fix / 100) - Math.round(t * SHARE.adv / 100);
    const shares = J.hits.length ? { fix: fix.kind ? fx : 0, adv: old.adv.id > 0 ? ad : 0, mgr: mg } : { fix: 0, adv: 0, mgr: 0 };
    out.push({ jc: o.id, day: o.day, vehicle: trim(j.vehicle_number).toUpperCase() || o.key, model: trim([j.make, j.model].filter(x => trim(x)).join(' ')).slice(0, 40),
      cust: trim(j.name).slice(0, 40), st: o.st, adv: X.advOf(j), issues: issuesOf(j), back: days(p.cday, o.day), old,
      hits: J.hits.map(({ _l, ...h }) => h), cost, fix, shares, trail: J.trail.map(({ g, line, pid, ...t2 }) => t2),
      what: J.hits.length ? J.hits.map(h => h.label).filter((x, i, a) => a.indexOf(x) === i).join(', ') : '',
      lastLines: J.oldL.filter(l => l.kind !== 'issue').slice(0, 8).map(l => l.name) });
  }
  // one comeback a last service: a second new job card against the same one (made twice, or back again before the first was
  // completed) is listed but takes nothing off again
  const first = new Map();
  for (const e of [...out].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.jc - b.jc))) {
    if (!e.hits.length) continue;
    if (first.has(e.old.jc)) { e.dup = first.get(e.old.jc); e.shares = { fix: 0, adv: 0, mgr: 0 }; } else first.set(e.old.jc, e.jc);
  }
  out.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : b.jc - a.jc));
  return out;
}
function all(S) {                                                    // worked out once a snapshot (again after 5 minutes: the counters' trail)
  const k = 'cb:all', m = S.memo, c = m && m.get(k);
  if (c && Date.now() - c.at < 300000) return c.v;
  const v = build(S);
  if (m) m.set(k, { at: Date.now(), v });
  return v;
}
const monthOf = d => S_(d).slice(0, 7);
function mgrName() {
  try { const r = db && db.all("SELECT name FROM accounts WHERE role = 'service' AND active = 1 ORDER BY id LIMIT 1"); return r && r[0] ? trim(r[0].name) : ''; } catch { return ''; }
}

/* ---------------- Attendance: each person's minus of a month (billing.incentives) ---------------- */
function feed(S, month) {
  const ev = all(S).filter(e => monthOf(e.day) === month), hit = ev.filter(e => e.hits.length && !e.dup);
  const one = () => ({ minus: 0, n: 0, items: [] }), mechanic = {}, adviser = {}, counter = [], manager = one();
  const add = (o, e, share, role) => {
    o.minus += share; o.n++;
    if (o.items.length < 40) o.items.push({ jc: e.jc, old: e.old.jc, vehicle: e.vehicle, day: e.day, what: e.what, cost: e.cost.total, share, role, pct: SHARE[role === 'advisor' ? 'adv' : role === 'manager' ? 'mgr' : 'fix'] });
  };
  for (const e of hit) {
    if (e.fix.kind === 'mechanic' && e.shares.fix > 0) add(mechanic[e.fix.id] = mechanic[e.fix.id] || one(), e, e.shares.fix, 'mechanic');
    if (e.fix.kind === 'counter' && e.shares.fix > 0) {
      let c = counter.find(x => x.name === e.fix.name && x.ctr === e.fix.ctr);
      if (!c) counter.push(c = { name: e.fix.name, ctr: e.fix.ctr, ...one() });
      add(c, e, e.shares.fix, 'counter');
    }
    if (e.shares.adv > 0) add(adviser[e.old.adv.id] = adviser[e.old.adv.id] || one(), e, e.shares.adv, 'advisor');
    if (e.shares.mgr > 0) add(manager, e, e.shares.mgr, 'manager');
  }
  return { ok: true, from: CB_FROM, days: CB_DAYS, max: CB_MAX, min: CB_MIN, shares: SHARE, n: hit.length, none: ev.filter(e => !e.hits.length).length, mechanic, adviser, counter, manager };
}

/* ---------------- the Comebacks page (owners, the service manager): view only ---------------- */
async function page(me, q) {
  if (!me || !(me.role === 'owner' || me.role === 'service' || me.svc)) throw Object.assign(new Error('Only the owners and the service manager see the comebacks.'), { status: 403 });
  if (!billing.on()) throw Object.assign(new Error('The old panel link is off, so there are no job cards to read.'), { status: 409 });
  const S = await billing.snapshot(), today = S.today || '', from = monthOf(CB_FROM), cur = monthOf(today) > from ? monthOf(today) : from;
  const months = []; for (let m = cur; m >= from && months.length < 24; m = prevMonth(m)) months.push(m);
  const month = /^\d{4}-\d{2}$/.test(S_(q && q.m)) && months.includes(S_(q.m)) ? S_(q.m) : cur;
  const ev = all(S).filter(e => monthOf(e.day) === month), f = feed(S, month);
  const ppl = [];
  for (const [id, o] of Object.entries(f.mechanic)) ppl.push({ role: 'Mechanic', name: (ev.find(e => e.fix.kind === 'mechanic' && String(e.fix.id) === id) || { fix: {} }).fix.name || `Mechanic ${id}`, minus: o.minus, n: o.n });
  for (const c of f.counter) ppl.push({ role: c.ctr ? `Counter ${c.ctr}` : 'Counter', name: c.name, minus: c.minus, n: c.n });
  for (const [id, o] of Object.entries(f.adviser)) ppl.push({ role: 'Advisor', name: (ev.find(e => String(e.old.adv.id) === id) || { old: { adv: {} } }).old.adv.name || `Advisor ${id}`, minus: o.minus, n: o.n });
  if (f.manager.n) ppl.push({ role: 'Service manager', name: mgrName() || 'Service manager', minus: f.manager.minus, n: f.manager.n });
  ppl.sort((a, b) => b.minus - a.minus);
  return { month, months, today, from: CB_FROM, days: CB_DAYS, max: CB_MAX, min: CB_MIN, shares: SHARE, mgr: mgrName() || 'Service manager',
    list: ev.filter(e => e.hits.length), none: ev.filter(e => !e.hits.length), people: ppl, minus: ppl.reduce((a, p) => a + p.minus, 0) };
}
const prevMonth = m => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${pad(mo - 1)}`; };

/* ---------------- the Service floor's New job card (this machine only) ---------------- */
// step 1: the vehicle's last completed job card, its lines, the parts' trail at the counter
async function last(q) {
  const S = await billing.snapshot(), X = base(S), key = plate(q.plate), not = iv(q.jc), today = S.today || '';
  if (!okPlate(key)) return { last: null };
  const p = lastOf(X, key, '9999-12-31', not);
  if (!p) return { last: null };
  const old = oldCard(X, p), L = linesOf(p.id, X), tr = (trailOf([p.id]).get(p.id) || []).map(trailRow);
  const used = new Set(), lines = L.map(l => {
    const t = l.kind === 'part' ? tr.find(x => !used.has(x) && ((x.line && x.line === l.item) || (x.pid && x.pid === l.pid))) : null;
    if (t) used.add(t);
    return { kind: l.kind, name: l.name, amount: l.amount, qty: l.qty || 0, trail: t ? { pushed: t.pushed, att: t.att, san: t.san, bill: t.bill, pick: t.pick } : null };
  });
  // a part pushed for it that is not on its bill (never given, not available, or tried For checking)
  const loose = tr.filter(t => !used.has(t) && !t.check).map(t => ({ part: t.part, pushed: t.pushed, given: t.given, na: t.na, who: t.who, ctr: t.ctr }));
  const back = today && p.cday ? days(p.cday, today) : null;
  return { last: { ...old, issues: issuesOf(p.j), lines, loose, back, within: back !== null && back <= CB_DAYS }, days: CB_DAYS };
}
// step 2: each issue typed: a repeat of the last job card (and whose work it was) or a new problem
async function match(b) {
  const S = await billing.snapshot(), X = base(S), key = plate(b.plate), not = iv(b.jc), today = S.today || '';
  const issues = (Array.isArray(b.issues) ? b.issues : []).map(x => trim(x).slice(0, 300)).filter(Boolean).slice(0, 30);
  const p = okPlate(key) ? lastOf(X, key, today || '9999-12-31', not) : null, back = p && today ? days(p.cday, today) : null;
  if (!p || back === null || back > CB_DAYS) return { within: false, back, days: CB_DAYS, items: issues.map(t => ({ t, repeat: false })) };
  const old = oldCard(X, p), tr = trailOf([p.id]).get(p.id) || [];
  const items = issues.map(t => {
    const J = judge(X, p, [t], [], tr), h = J.hits[0], r = readIssue(t);
    if (!h) return { t, repeat: false, skip: r.skip === 'accident' ? 'Accident: never counted' : r.skip === 'washing' ? 'Washing: never counted' : '' };
    const f = J.fault;
    return { t, repeat: true, label: h.label, words: h.words, why: h.why, lines: h.lines, counter: J.trail.length ? J.trail.map(x => ({ part: x.part, ctr: x.ctr, given: x.given, na: x.na, who: x.who,
      san: x.san, pick: x.pick })) : [], fault: f ? { who: f.who || (f.ctr ? `Counter ${f.ctr}` : 'The counter'), part: f.part } : null };
  });
  return { within: true, back, days: CB_DAYS, last: { jc: old.jc, done: old.done, mech: old.mech.name, adv: old.adv.name }, items };
}

function routes(router) {
  router.get('/cb/list', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try { res.json(await page(req.me, req.query || {})); }
    catch (e) { if (!e.status) console.error('comebacks:', e); res.status(e.status || 502).json({ error: e.status ? e.message : 'The job cards could not be read just now. Try again in a minute.' }); }
  });
}
function pub(router, localOnly) {
  const go = fn => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!localOnly(req)) return res.status(404).json({ error: 'Not found.' });
    try { if (!billing.on()) return res.json({ off: true }); res.json(await fn(req)); }
    catch (e) { console.error('comebacks (pub):', e.message); res.status(502).json({ error: 'The job cards could not be read just now.' }); }
  };
  router.get('/pub/cb/last', go(req => last(req.query || {})));
  router.post('/pub/cb/match', go(req => match(req.body && typeof req.body === 'object' ? req.body : {})));
}

module.exports = { routes, pub, feed, all, page, last, match, groupsOf, readIssue, issueList, CB_FROM, CB_DAYS, CB_MAX, CB_MIN, SHARE };
