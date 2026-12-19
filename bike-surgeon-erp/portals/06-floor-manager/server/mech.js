// The mechanic manager's pages in the Service floor (Sam, 29 Nov 2026: "Sameer ka portal ... purane mechanic panel jaisa"): the
// old mechanic portal's own work (mechanic.bikesurgeon.online/app/admin of 2 Nov 2026), saved in the same tables in the same
// way, so the old mechanic portal, the service app, the cashier and these pages all see one and the same job card:
//   assign     job-details.php assign_mechanic: the mechanic BUSY; the job card's mechanic, bay and delivery time, APPROVED,
//              ONGOING, mechanic_assigned_at + initiated_at = now; then the customer's app message "Service Started"
//              (a_notification; the customer found by the job card's phone)
//   pause      stop_stream: stream STOPPED, status STREAM_STOPPED, completed_at = now; the mechanic ACTIVE again when he has
//              no other ongoing or paused job card (Pause stays, only for a job of more than one day)
//   done       Work done (Sam 1 Dec 2026, Figma "Sameer job card flow"): the mechanic finished the bike. Written in the billing
//              database like pause (the live view stops, the mechanic is free); this panel notes it apart (server/flow.js),
//              so the job card is "Work done" and not "Paused". Only then the customer's issues are marked.
//   again      Start work again, only when the bike needs more work: ONGOING, the stream ACTIVE, the mechanic BUSY; the marks stay
//   complete   Service complete: Work done and every customer issue marked (Done, or Not done with the reason). Sam 8 Dec
//              6:02 PM IST: the checks are optional, so it never waits for the Level 2 check or check 2 of the bike check
//              (server/insp.js), which it waited for since 1 and 5 Dec. Sam 8 Dec 6:45 PM IST ("service complete will done
//              by advisors only dont give that to sameer"): the service advisors mark it (and Sultan and the owners, who
//              also complete job cards), on their job card page (public/wf.js), not the mechanic manager. Noted here, and
//              the customer's app message "Service Complete" (a_notification, with the job card number; the customer
//              app's bridge reads it)
//   estimate   update_estimate (parts_estimate)
//   parts      push_products (a parts request of the parts typed) and push_return (one part of the job card's latest bill)
//   checklist  checklist_mark: a customer issue Done or Not done (Not done needs the reason)
//   point      update_checkpoint: one of the 23 bike check points, merged into the saved ones
//   qc         job-details.php's 3-level check: Level 1 (the mechanic, before the work) and 2 (the mechanic manager, after it)
//              here; Level 3 (the advisor's test ride) on the advisors' job card page; a level opens when the one before it
//              passed, and any Issue saves the level as rework. Optional since Sam's 8 Dec ask: nothing waits for it
//   trays      ajax/tray-action.php: PENDING -> ACCEPTED -> DONE
//   mechanic   add_mechanic: a new mechanic (name + phone; a phone only once)
// Who: the mechanic manager's login (its number on this panel's setting mech_mgr, which tools/name-logins.js writes) and the
// owner; Level 3: the service advisors, the service manager and the owner. The part push (Sam, 1 Dec 2026: "पार्ट पुश खाली
// प्रसाद करेगा"): the parts login (Prasad, its number on the setting parts_push), the mechanic manager and the owner push the
// parts of a job card's vehicle, picked in the front door's part list (front-door/server/vparts.js) or typed; the parts login
// changes nothing else. The database login is the job card login of
// server/newjc.js; bash /root/bs-erp-update.sh mechanic gives it these tables and switches the buttons on (MECH_WRITE=1).
'use strict';
const C = require('./clock');
const db = require('./db');
const live = require('./billing');
const NJ = require('./newjc');
const flow = require('./flow');
const { mysql, rows, ready, q, J, sub } = NJ.db;

const env = k => String(process.env[k] || '').trim();
const on = () => env('MECH_WRITE') === '1' && live.on() && !!(env('JC_DB_USER') && env('JC_DB_PASS'));
const fail = (status, msg) => Object.assign(new Error(msg), { status });
const num = v => { const n = Number(String(v ?? '').replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : 0; };
const pad = n => String(n).padStart(2, '0');
const ymdHis = d => `${C.ymd(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;   // date('Y-m-d H:i:s')
const mb = (s, n) => Array.from(String(s)).slice(0, n).join('');   // mb_substr($s, 0, $n)
// PHP's json_encode: '/' written '\/', and without JSON_UNESCAPED_UNICODE every character past ASCII as \uXXXX
const phpJson = (v, uni = false) => { const s = JSON.stringify(v).replace(/\//g, '\\/'); return uni ? s : s.replace(/[\u0080-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')); };
const falsy = v => v === undefined || v === null || v === false || v === 0 || v === '' || v === '0' || (Array.isArray(v) && !v.length);   // PHP's !$v and empty()

// ---------------- who --------------------------------------------------------------------------------------------------------
// the mechanic manager logins: their numbers on this panel's setting mech_mgr
function mmPhones() { try { const l = JSON.parse(db.setting('mech_mgr', '[]') || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); } }
// the parts login: its number on the setting parts_push
function ppPhones() { try { const l = JSON.parse(db.setting('parts_push', '[]') || '[]'); return new Set(Array.isArray(l) ? l.map(String) : []); } catch { return new Set(); } }
function flag(user) {
  if (user && user.role !== 'owner' && mmPhones().has(String(user.phone))) { user.mech = true; user.roleLabel = 'Mechanic manager'; }
  else if (user && user.role !== 'owner' && ppPhones().has(String(user.phone))) { user.pp = true; user.roleLabel = 'Parts'; }
  return user;
}
const isMM = u => !!u && (u.role === 'owner' || u.mech === true);
const canPush = u => isMM(u) || (!!u && u.pp === true);
const isAdv = u => !!u && !u.mech && !u.pp && ['owner', 'service_manager', 'service_advisor'].includes(u.role);
// Sam 11 Dec 11:35 AM IST: the service advisors do every step too, all optional: Work done, the customer's issues (with Edit),
// all 3 levels of the check and the 3 bike checks, Complete job card at any stage
const levelsOf = u => (!u ? [] : u.role === 'owner' || isAdv(u) ? [1, 2, 3] : u.mech ? [1, 2] : []);
// Service complete: the service advisors, Sultan and the owners (Sam 8 Dec 6:45 PM IST), not the mechanic manager, the parts,
// pickup or follow-up logins
const canSc = u => isAdv(u) && !u.pick && !u.fu;
// Work done, Start work again and the customer's issues: the mechanic manager, the owners and (Sam 11 Dec) the advisors
const canFloor = u => isMM(u) || canSc(u);
function floorOnly(u) { if (!canFloor(u)) throw fail(403, 'Only the mechanic manager, the advisors or the owner can do this.'); }
function mmOnly(u) { if (!isMM(u)) throw fail(403, 'Only the mechanic manager or the owner can do this.'); }

// ---------------- a job card, read again before each change ----------------------------------------------------------------
const MS = "CASE WHEN status='ONGOING' THEN 'o' WHEN status='STREAM_STOPPED' THEN 's' WHEN status='COMPLETED' THEN 'c' WHEN status='NOT_APPROVED' THEN 'n' ELSE '' END";
async function jcOf(id) {
  const n = Math.floor(Number(id));
  if (!(n > 0) || n > 2e9) throw fail(404, 'No such job card.');
  const r = (await rows(`SELECT ${J({ id: 'id', p: 'vehicle_number', ph: 'phone', mech: 'mechanic_id', bay: 'bay_id', st: sub('status', 24), ap: sub('approval', 16),
    ss: sub('stream_status', 16), ms: MS, cp: 'checkpoint_status', gs: 'general_service_checklist', pe: 'parts_estimate', due: sub('delivery_time', 30),
    ca: sub('completed_at', 30) })} FROM \`job_card\` WHERE id = ${n};`))[0];
  if (!r) throw fail(404, `Job card #${n} was not found.`);
  r.id = n;
  return r;
}
const plateOf = j => String(j.p ?? '').toUpperCase();   // strtoupper($job['vehicle_number'])
// one change of a job card at a time (two quick taps, or two people)
const BUSY = new Set();
async function one(id, fn) {
  const k = String(Math.floor(Number(id)));
  if (BUSY.has(k)) throw fail(409, 'Saving, one moment.');
  BUSY.add(k);
  try { await ready(); return await fn(); } finally { BUSY.delete(k); live.tick(); }
}

// ---------------- assign (and reassign) ------------------------------------------------------------------------------------
const DUE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;   // the page's datetime-local box, saved as it is (like the old page)
async function assign(user, id, b) {
  mmOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), mid = Math.floor(num(b.mechanic)), bid = Math.floor(num(b.bay)), due = String(b.due ?? '').trim();
    if (j.ms === 'c' || j.ms === 'n') throw fail(409, `Job card #${j.id} is already closed: it is not changed here.`);
    if (!(mid > 0)) throw fail(422, 'Select a mechanic.');
    if (!(bid > 0)) throw fail(422, 'Select a bay.');
    if (!DUE.test(due)) throw fail(422, 'Set delivery time.');
    const [m] = await rows(`SELECT ${J({ id: 'id', n: 'name' })} FROM \`mechanic\` WHERE id = ${mid};`);
    if (!m) throw fail(404, 'This mechanic is not in the list any more.');
    const [bay] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`bay\` WHERE id = ${bid};`);
    if (!bay) throw fail(404, 'This bay is not in the list any more.');
    const ts = ymdHis(C.now());
    await mysql(`START TRANSACTION;\nUPDATE \`mechanic\` SET \`status\`='BUSY' WHERE id=${mid};\n` +
      `UPDATE \`job_card\` SET mechanic_id=${q(mid)}, bay_id=${q(bid)}, delivery_time=${q(due)}, approval='APPROVED', status='ONGOING', ` +
      `mechanic_assigned_at=${q(ts)}, initiated_at=${q(ts)} WHERE id=${j.id};\nCOMMIT;`);
    flow.clear(j.id);   // in work again: an old Work done no longer counts
    // the customer's app (sendAppNotification): the job card's phone, its customer (else 0)
    let warn = '';
    try {
      const phone = j.ph === null || j.ph === undefined ? '' : String(j.ph);
      let uid = 0;
      if (!falsy(phone)) { const [u] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`user\` WHERE userphone=${q(phone)} ORDER BY id LIMIT 1;`); if (u) uid = Math.floor(num(u.id)); }
      const veh = plateOf(j), mn = m.n === null || m.n === undefined ? 'Mechanic' : String(m.n);
      await mysql('INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES (' +
        `${q('🔧 Service Started — ' + veh)}, ${q(`Your bike ${veh} service has started at Bike Surgeon! Mechanic ${mn} is working on your bike. We will notify you when done.`)}, ` +
        `'new', ${q(ts)}, ${q(uid)}, ${q(phone)});`);
    } catch (e) { warn = 'The mechanic is assigned, but the customer\'s app message could not be saved.'; console.error('Mechanic manager, app message:', e.message); }
    return { ok: true, msg: 'Mechanic assigned! Service started.', warn };
  });
}

// ---------------- pause: the stream stopped, the mechanic free --------------------------------------------------------------
async function pause(user, id) {
  mmOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), mid = Math.floor(num(j.mech));
    if (j.ms !== 'o' || String(j.ss ?? '').trim().toUpperCase() === 'STOPPED') throw fail(409, `Job card #${j.id} is not ongoing, so it cannot be paused.`);
    const ts = ymdHis(C.now());
    await mysql(`START TRANSACTION;\nUPDATE \`job_card\` SET \`stream_status\`='STOPPED', \`status\`='STREAM_STOPPED', \`completed_at\`=${q(ts)} WHERE id=${j.id};\n` +
      (mid > 0 ? `UPDATE \`mechanic\` SET \`status\`='ACTIVE' WHERE id=${mid} AND (SELECT COUNT(*) FROM \`job_card\` WHERE mechanic_id=${mid} AND status IN ('ONGOING','STREAM_STOPPED') AND id!=${j.id}) = 0;\n` : '') +
      'COMMIT;');
    return { ok: true, msg: 'Paused. The mechanic is free when he has no other job card.' };
  });
}

// ---------------- Work done, Start work again, Service complete (Figma "Sameer job card flow", 1 Dec 2026) ------------------
const flowOf = j => flow.stateOf(j.id, j.ms, j.ca);
const isMarked = st => ['done', 'not_done'].includes(String(st ?? '').trim().toLowerCase());
async function issuesOf(n) {
  return rows(`SELECT ${J({ id: 'id', t: 'item', st: sub('status', 16), why: 'reason', at: sub('updated_at', 30) })} FROM \`job_card_checklist\` WHERE job_card_id=${n} ORDER BY id ASC;`);
}
// what Work done writes, what Pause writes (a paused job card gets its completed_at again: the work finished now), and its note
async function wdWrite(user, j) {
  const mid = Math.floor(num(j.mech)), ts = ymdHis(C.now());
  await mysql(`START TRANSACTION;\nUPDATE \`job_card\` SET \`stream_status\`='STOPPED', \`status\`='STREAM_STOPPED', \`completed_at\`=${q(ts)} WHERE id=${j.id};\n` +
    (mid > 0 ? `UPDATE \`mechanic\` SET \`status\`='ACTIVE' WHERE id=${mid} AND (SELECT COUNT(*) FROM \`job_card\` WHERE mechanic_id=${mid} AND status IN ('ONGOING','STREAM_STOPPED') AND id!=${j.id}) = 0;\n` : '') +
    'COMMIT;');
  flow.workDone(j.id, mb(String(user.name || ''), 80), C.stamp(C.now()), ts);
}
async function workDone(user, id) {
  floorOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), mid = Math.floor(num(j.mech));
    if (j.ms === 'c' || j.ms === 'n') throw fail(409, `Job card #${j.id} is already closed.`);
    if (!(mid > 0)) throw fail(409, 'Give a mechanic first.');
    if (flowOf(j)) throw fail(409, 'Work done is already saved for this job card.');
    if (j.ms !== 'o' && j.ms !== 's') throw fail(409, `Job card #${j.id} is not in work.`);
    await wdWrite(user, j);
    return { ok: true, msg: 'Work done. The live view stopped and the mechanic is free. The customer\'s issues can be marked now (optional).' };
  });
}
async function again(user, id) {
  floorOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), mid = Math.floor(num(j.mech));
    if (j.ms !== 's' || !flowOf(j)) throw fail(409, 'This job card is not marked Work done.');
    if (!(mid > 0)) throw fail(409, 'Give a mechanic first.');
    await mysql(`START TRANSACTION;\nUPDATE \`mechanic\` SET \`status\`='BUSY' WHERE id=${mid};\n` +
      `UPDATE \`job_card\` SET \`status\`='ONGOING', \`stream_status\`='ACTIVE' WHERE id=${j.id};\nCOMMIT;`);
    flow.clear(j.id);
    return { ok: true, msg: 'Work started again. The marks stay.' };
  });
}
// Service complete's note and the customer's app message ("Service Complete"); never throws for the message
async function scNote(user, j) {
  const now = C.now();
  flow.complete(j.id, mb(String(user.name || ''), 80), C.stamp(now));
  // the customer's app (as the Service Started message): the job card's phone, its customer (else 0); the job card number in
  // the text is how the customer app's bridge finds its booking
  try {
    const phone = j.ph === null || j.ph === undefined ? '' : String(j.ph);
    let uid = 0;
    if (!falsy(phone)) { const [u] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`user\` WHERE userphone=${q(phone)} ORDER BY id LIMIT 1;`); if (u) uid = Math.floor(num(u.id)); }
    const veh = plateOf(j);
    await mysql('INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES (' +
      `${q('✅ Service Complete — ' + veh)}, ${q(`Your bike ${veh} service is complete at Bike Surgeon (job card #${j.id}). Our advisor does the final check, then the bill comes.`)}, ` +
      `'new', ${q(ymdHis(now))}, ${q(uid)}, ${q(phone)});`);
    return '';
  } catch (e) { console.error('Mechanic manager, app message:', e.message); return 'Service complete is saved, but the customer\'s app message could not be saved.'; }
}
// Sam 11 Dec 11:35 AM IST: every step is optional. Service complete no longer waits for the customer's issues (what is not
// marked stays as it is), and a job card still in work with its mechanic gets its Work done first, in the same tap.
async function complete(user, id) {
  if (!canSc(user)) throw fail(403, 'Service complete is marked by the service advisors.');
  return one(id, async () => {
    let j = await jcOf(id), st = flowOf(j);
    const mid = Math.floor(num(j.mech));
    if (!st && (j.ms === 'o' || j.ms === 's') && mid > 0) { await wdWrite(user, j); j = await jcOf(j.id); st = flowOf(j); }
    if (j.ms !== 's' || !st) throw fail(409, j.ms === 'c' ? `Job card #${j.id} is already completed.` : j.ms === 'n' ? `The customer did not approve job card #${j.id}.`
      : !(mid > 0) ? 'Give a mechanic first: Service complete comes after the work.' : `Job card #${j.id} is not in work.`);
    if (st.sc) throw fail(409, 'Service complete is already saved for this job card.');
    const warn = await scNote(user, j);
    return { ok: true, msg: 'Service complete. The customer\'s app shows it.', warn };
  });
}
// Complete job card at any stage (server/wf.js, Sam 11 Dec): Work done (a bike still in work with its mechanic) and Service
// complete are saved by themselves first; what cannot be saved (no mechanic given yet) is left out. The Service complete it
// saved or found: { at, by }, else null
async function autoDone(user, id) {
  return one(id, async () => {
    let j = await jcOf(id), st = flowOf(j);
    if (j.ms === 'n') return null;
    if (!st && (j.ms === 'o' || j.ms === 's') && Math.floor(num(j.mech)) > 0) { await wdWrite(user, j); j = await jcOf(j.id); st = flowOf(j); }
    if (st && !st.sc && j.ms === 's') { await scNote(user, j); st = flowOf(j); }
    return st && st.sc ? { at: st.sc, by: st.scBy || '' } : null;
  });
}

// ---------------- the parts: estimate, request, return ---------------------------------------------------------------------
async function estimate(user, id, b) {
  mmOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), raw = String(b.value ?? '').trim();
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(raw)) throw fail(422, 'Enter valid amount');
    const v = Number(raw);
    await mysql(`UPDATE job_card SET parts_estimate=${q(String(v))} WHERE id=${j.id};`);   // (float) as PHP writes it: 1500, 1500.5
    return { ok: true, msg: 'Saved!' };
  });
}
// a line's own name first (Saniya can bill a part under another name, Sam 16 Dec): the same name Return orders looks for on the
// bill (01-admin-panel server/wf.js lineOf)
async function billParts(n) {
  const r = await rows(`SELECT ${J({ id: 'ii.id', n: "COALESCE(NULLIF(TRIM(ii.name),''),p.name,'Item')", pn: "COALESCE(NULLIF(TRIM(ii.serial_no),''),p.serial_no,'-')", q: 'ii.qty' })} FROM \`invoice_items\` ii LEFT JOIN \`cms_products\` p ` +
    `ON p.id=ii.product_id WHERE ii.invoice_id=(SELECT id FROM \`invoice\` WHERE job_card_id=${n} ORDER BY id DESC LIMIT 1) ORDER BY ii.id ASC;`);
  return r.map(x => ({ id: num(x.id), n: String(x.n ?? ''), pn: String(x.pn ?? ''), q: num(x.q) }));
}
async function returnsOf(n) {
  const r = await rows(`SELECT ${J({ id: 'id', st: sub('status', 16), at: sub('pushed_at', 30), prod: 'products' })} FROM \`service_parts_request\` WHERE job_card_id=${n} AND request_type='return' ORDER BY id DESC;`);
  return r.map(x => {
    let names = []; try { const v = JSON.parse(x.prod); names = Array.isArray(v) ? v.map(y => String(y ?? '')) : [String(x.prod ?? '')]; } catch { names = [String(x.prod ?? '')]; }
    return { id: num(x.id), st: String(x.st ?? ''), at: String(x.at ?? ''), names };
  });
}
// one part of a push: from the part list {n, pn, q} it is written "NAME · PART NO" (× qty when more than one), so the parts desk
// sees the exact part and its number; a typed part as typed. The same part twice is written once.
function partLine(x) {
  if (x && typeof x === 'object') {
    const n = String(x.n ?? '').replace(/\s+/g, ' ').trim(), pn = String(x.pn ?? '').replace(/\s+/g, ' ').trim().slice(0, 40), qn = Math.floor(num(x.q));
    const t = mb(pn ? `${mb(n || 'Part', 140)} · ${pn}` : n, 190);
    return t && qn > 1 ? `${t} × ${Math.min(qn, 99)}` : t;
  }
  return mb(String(x ?? '').replace(/\s+/g, ' ').trim(), 200);
}
async function parts(user, id, b) {
  if (!canPush(user)) throw fail(403, 'Only the parts login, the mechanic manager or the owner can push parts.');
  // Sam 4 Dec (inventory points, 4): For checking: the part goes out to the mechanic and must come back; nothing goes on the invoice
  // (the admin panel's parts flow keeps the loop: server/wf.js chkAdd, 01-admin-panel/server/billwrite.js)
  const check = b.purpose === 'check', W = check ? require('./wf') : null;
  if (check && !W.chkOn()) throw fail(409, 'For checking needs the admin panel\'s update first: the owner runs the update.');
  return one(id, async () => {
    const j = await jcOf(id), seen = new Set(), list = [];
    for (const x of (Array.isArray(b.parts) ? b.parts : []).slice(0, 60)) {
      const t = partLine(x), k = t.toLowerCase();
      if (!t || seen.has(k)) continue;
      seen.add(k); list.push(t);
      if (list.length >= 30) break;
    }
    if (!list.length) throw fail(422, 'Add at least one part');
    // products = the page's own JSON.stringify of the parts typed
    const sql = 'INSERT INTO `service_parts_request` (`job_card_id`,`bike_number`,`products`,`status`,`pushed_at`,`request_type`) ' +
      `VALUES (${q(j.id)},${q(plateOf(j))},${q(JSON.stringify(list))},'pending',${q(ymdHis(C.now()))},'request');`;
    if (!check) { await mysql(sql); return { ok: true, msg: 'Parts request pushed.' }; }
    const spr = await NJ.db.insertId(sql);
    let ok = false;
    try { ok = W.chkAdd(spr, user, ymdHis(C.now())); } catch (e) { console.error('Mechanic manager, for checking:', e.message); }
    if (!ok) return { ok: true, msg: 'Parts request pushed.', warn: 'It went as For invoice: the admin panel did not take For checking. Tell the counter it comes back.' };
    return { ok: true, msg: `Pushed For checking: ${list.length === 1 ? 'the part comes' : 'the parts come'} back to the counter.` };
  });
}
async function giveBack(user, id, b) {
  // Sam 18 Dec 3:33 PM IST: the parts login (Prasad) returns a part too, not only the mechanic manager
  if (!canPush(user)) throw fail(403, 'Only the parts login, the mechanic manager or the owner can return a part.');
  // Sam 4 Dec (Flow 9): the reason and a note; the return then waits on Saniya's Return orders (server/wf.js, the admin panel)
  const W = require('./wf'), why = String(b.why ?? '').trim(), note = mb(String(b.note ?? '').replace(/\s+/g, ' ').trim(), 300);
  if (!W.RET_WHY.includes(why)) throw fail(422, 'Pick why the part goes back.');
  if (why === 'Other' && !note) throw fail(422, 'Write why the part goes back.');
  return one(id, async () => {
    const j = await jcOf(id), item = String(b.item ?? '').trim();
    if (!item) throw fail(422, 'Pick the part to return.');
    if (!(await billParts(j.id)).some(p => p.n.trim() === item)) throw fail(409, 'This part is not on the bill of this job card.');   // a billing name can end with a space
    const low = item.toLowerCase();
    if ((await returnsOf(j.id)).some(r => r.st !== 'done' && r.names.some(x => x.trim().toLowerCase() === low))) throw fail(409, `A return of "${item}" is already waiting.`);
    const at = ymdHis(C.now());
    const spr = await NJ.db.insertId('INSERT INTO `service_parts_request` (`job_card_id`,`bike_number`,`products`,`status`,`pushed_at`,`request_type`) ' +
      `VALUES (${q(j.id)},${q(plateOf(j))},${q(phpJson([item]))},'pending',${q(at)},'return');`);
    let warn = '';
    try {
      const v = live.view(), c = v && v.cards ? v.cards.find(x => x.id === j.id) : null;
      if (!W.retAdd({ jc: j.id, plate: plateOf(j), model: c ? [c.mk, c.mo].filter(Boolean).join(' ') : '', part: item, why, note, mech: c ? c.mech : '', by: String(user.name || ''), at, spr }))
        warn = 'Saniya\'s Return orders do not have it: the admin panel is not updated yet.';
    } catch (e) { warn = 'Saniya\'s Return orders do not have it: ' + e.message; console.error('Mechanic manager, return:', e.message); }
    return { ok: true, msg: 'Return asked. Saniya sees it on Return orders.', warn };
  });
}

// ---------------- the customer's issues and the 23 bike check points ------------------------------------------------------
// who changed each customer issue last (the billing keeps only the time): "Done · Sharath, 11:40 am" on the job card
let ISSL = false;
function issLocal() { if (ISSL) return; db.get().exec('CREATE TABLE IF NOT EXISTS mm_iss (item INTEGER PRIMARY KEY, jc INTEGER NOT NULL, act TEXT, by TEXT, at TEXT)'); ISSL = true; }
function issNote(jc, item, act, user) {
  issLocal();
  db.run('INSERT INTO mm_iss (item, jc, act, by, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(item) DO UPDATE SET act = excluded.act, by = excluded.by, at = excluded.at',
    item, jc, act, mb(String((user && user.name) || ''), 60), C.stamp(C.now()));
}
const issBy = n => { issLocal(); return new Map(db.all('SELECT item, act, by, at FROM mm_iss WHERE jc = ?', n).map(r => [Math.floor(num(r.item)), r])); };
async function mark(user, id, b) {
  floorOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), item = Math.floor(num(b.item)), st = b.status === 'done' ? 'done' : 'not_done', why = String(b.reason ?? '').trim();
    if (!(item > 0)) throw fail(422, 'Pick the issue.');
    if (st === 'not_done' && !why) throw fail(422, 'Enter reason for not done');
    if (j.ms === 'n') throw fail(409, `The customer did not approve job card #${j.id}: its issues stay as they are.`);
    // the mechanic manager: no Done / Not done while the bike is still being worked on (a completed job card can still be
    // marked); Sam 11 Dec: the advisors mark them at any step (optional), and fix a wrong mark
    if (isMM(user)) {
      if (!(Math.floor(num(j.mech)) > 0)) throw fail(409, 'Give a mechanic first.');
      if (j.ms !== 'c' && !flowOf(j)) throw fail(409, 'Mark the issues after Work done: the bike is still being worked on.');
    }
    const [x] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`job_card_checklist\` WHERE id=${item} AND job_card_id=${j.id};`);
    if (!x) throw fail(404, 'This issue is not on this job card.');
    await mysql(`UPDATE job_card_checklist SET status='${st}', reason=${q(mb(why, 500))}, updated_at=${q(ymdHis(C.now()))} WHERE id=${item} AND job_card_id=${j.id};`);
    issNote(j.id, item, st, user);
    return { ok: true, msg: st === 'done' ? 'Marked done.' : 'Marked not done.' };
  });
}
// the job card's issue text (What the customer said: "1. text — Remark: remark" a line, as New job card and the service app
// write it) follows the list after an Edit, each remark kept with its issue; a text in any other form is left as it is
async function issueText(n) {
  const [r] = await rows(`SELECT ${J({ it: sub('issue_text', 2000) })} FROM \`job_card\` WHERE id = ${n};`);
  const old = String((r && r.it) || ''), lines = old.split(/\r?\n/).filter(l => l.trim()), rem = new Map();
  const LN = /^\s*\d+\.\s*(.*?)(?:\s+—\s+Remark:\s*(.*?))?\s*$/;
  if (lines.some(l => !LN.test(l))) return;
  for (const l of lines) { const m = LN.exec(l); if (m[2]) rem.set(m[1].trim().toLowerCase(), m[2].trim()); }
  const items = await issuesOf(n);
  const text = mb(items.map((x, i) => { const t = String(x.t ?? '').trim(), k = rem.get(t.toLowerCase()); return `${i + 1}. ${t}${k ? ' — Remark: ' + k : ''}`; }).join('\r\n'), 1000);
  await mysql(`UPDATE \`job_card\` SET issue_text=${q(text)} WHERE id=${n};`);
}
// Sam 11 Dec 11:35 AM IST: Edit on the customer's issues (the advisors, the mechanic manager, the owners): change the words,
// add an issue, take one out (a mark stays with its issue)
async function issueEdit(user, id, b) {
  floorOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), act = String(b.act || ''), item = Math.floor(num(b.item)), t = mb(String(b.text ?? '').replace(/\s+/g, ' ').trim(), 300);
    if (j.ms === 'n') throw fail(409, `The customer did not approve job card #${j.id}: its issues stay as they are.`);
    if (!['add', 'edit', 'remove'].includes(act)) throw fail(400, 'Add, change or take out?');
    if (act !== 'remove' && !t) throw fail(422, 'Write the issue.');
    const cur = await issuesOf(j.id), same = x => String(x.t ?? '').trim().toLowerCase() === t.toLowerCase();
    let k = item;
    if (act === 'add') {
      if (cur.length >= 40) throw fail(409, 'Up to 40 issues on one job card.');
      if (cur.some(same)) throw fail(409, 'This issue is on the list already.');
      const out = (await mysql(`INSERT INTO \`job_card_checklist\` (job_card_id, item, status) VALUES (${j.id}, ${q(t)}, 'pending');\nSELECT LAST_INSERT_ID();`)).trim().split('\n');
      k = Math.floor(Number(out[out.length - 1])) || 0;
    } else {
      const x = cur.find(y => Math.floor(num(y.id)) === item);
      if (!x) throw fail(404, 'This issue is not on this job card any more. Look again.');
      if (act === 'edit') {
        if (cur.some(y => y !== x && same(y))) throw fail(409, 'This issue is on the list already.');
        await mysql(`UPDATE \`job_card_checklist\` SET item=${q(t)} WHERE id=${item} AND job_card_id=${j.id};`);
      } else await mysql(`DELETE FROM \`job_card_checklist\` WHERE id=${item} AND job_card_id=${j.id};`);
    }
    try { await issueText(j.id); } catch (e) { console.error('Customer issues, issue text:', e.message); }
    if (k > 0) { if (act === 'remove') { issLocal(); db.run('DELETE FROM mm_iss WHERE item = ?', k); } else issNote(j.id, k, act === 'add' ? 'added' : 'changed', user); }
    return { ok: true, msg: act === 'add' ? 'Issue added.' : act === 'edit' ? 'Issue changed.' : 'Issue taken out.' };
  });
}
const pointsOf = j => { let cur = {}; try { const d = JSON.parse(j.cp || 'null'); if (d && typeof d === 'object') cur = Array.isArray(d) ? Object.assign({}, d) : d; } catch { /* not JSON */ } return cur; };
async function point(user, id, b) {
  mmOnly(user);
  // Sam 5 Dec: a job card with the 3 bike checks (server/insp.js) is changed only there (check 2 after the work)
  if (require('./insp').applies(Math.floor(num(id)))) throw fail(409, 'This job card has the 3 bike checks: mark the parts in check 2 (after work).');
  return one(id, async () => {
    const j = await jcOf(id), label = String(b.label ?? '').trim(), st = String(b.status ?? '').trim(), date = String(b.date ?? '').trim();
    if (!NJ.POINTS.includes(label) || !NJ.POINT_ST.includes(st)) throw fail(422, 'Invalid input');
    if (st === 'scheduled' && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw fail(422, 'Pick the date of the next service for this point.');
    // merged into what is saved now (read again just above), never overwriting the other points
    const cur = pointsOf(j);
    cur[label] = { status: st, date: st === 'scheduled' ? date : null };
    await mysql(`UPDATE job_card SET checkpoint_status=${q(phpJson(cur))} WHERE id=${j.id};`);
    return { ok: true };
  });
}

// ---------------- the 3-level vehicle check ---------------------------------------------------------------------------------
// job-details.php's own copy of the check ("inline — no separate file needed", 9 Oct 2026), the one the saved checks match:
// the points are the General Service Checklist points ticked on the job card, Level 3 adds TEST RIDE TAKEN first, and a job
// card without such points needs no check
const QC = {
  1: { title: 'Level 1 — Mechanic Check', when: 'Before starting the work', who: 'Mechanic', fixed: [] },
  2: { title: 'Level 2 — Mechanic Manager Check', when: 'After the work is completed', who: 'Mechanic Manager', fixed: [] },
  3: { title: 'Level 3 — Service Advisor Check', when: 'Once completed — with the test ride', who: 'Service Advisor', fixed: ['TEST RIDE TAKEN'] },
};
// qc_advisor_points: each General Service Checklist point ticked, with the advisor's answer (yes / maybe / not)
function advisorPoints(j) {
  const pts = [];
  let d = null; try { d = JSON.parse(String(j.gs ?? '')); } catch { /* not JSON */ }
  if (d && typeof d === 'object') {
    for (const [label, v] of Object.entries(d)) {
      let a;
      if (v && typeof v === 'object') { if (falsy(v.checked)) continue; a = ['yes', 'maybe', 'not'].includes(v.answer) ? v.answer : 'yes'; } else { if (falsy(v)) continue; a = 'yes'; }
      pts.push({ label: String(label), ans: a });
    }
  }
  return pts;
}
const qcPoints = (j, level, adv = advisorPoints(j)) => [...QC[level].fixed.map((f, i) => ({ key: 'f' + i, label: f, must: level === 3 && i === 0 })),
  ...adv.map((a, i) => ({ key: 'a' + i, label: a.label, must: false }))];
// the latest record of each level
async function qcGet(n) {
  const r = await rows(`SELECT ${J({ id: 'id', lv: 'level', st: 'status', by: 'checked_by', it: 'items', notes: 'notes', at: 'checked_at' })} FROM \`job_card_qc\` WHERE job_card_id=${n} ORDER BY id ASC;`);
  const out = { 1: null, 2: null, 3: null };
  for (const x of r) { const L = Math.floor(num(x.lv)); if (L >= 1 && L <= 3) out[L] = x; }
  return out;
}
const passed = rec => !!rec && rec.st === 'passed';
const itemsOf = rec => { try { const v = JSON.parse((rec && rec.it) || '[]'); return Array.isArray(v) ? v.filter(x => x && typeof x === 'object').map(x => ({ label: String(x.label ?? ''), s: String(x.s ?? ''), n: String(x.n ?? '') })) : []; } catch { return []; } };
async function qc(user, id, b) {
  const level = Math.floor(num(b.level));
  if (!levelsOf(user).includes(level)) throw fail(403, 'This level is not done from this login.');
  return one(id, async () => {
    const j = await jcOf(id), by = String(b.by ?? '').trim(), notes = String(b.notes ?? '').trim();
    const ans = b.answers && typeof b.answers === 'object' && !Array.isArray(b.answers) ? b.answers : null;
    if (!by) throw fail(422, 'Enter the name of the person checking');
    if (!ans) throw fail(422, 'No check points received');
    const adv = advisorPoints(j);
    if (!adv.length) throw fail(409, 'No General Service Checklist points on this job card, so the 3-level check is not required.');
    const g = await qcGet(j.id);
    if (level >= 2 && !passed(g[level - 1])) throw fail(409, `Level ${level - 1} must be passed first`);
    const items = []; let ok = true;
    for (const p of qcPoints(j, level, adv)) {
      const a = ans[p.key], st = a && typeof a === 'object' ? String(a.s ?? '') : '', nt = a && typeof a === 'object' ? String(a.n ?? '').trim() : '';
      if (!['ok', 'issue'].includes(st)) throw fail(422, `Check every point: "${p.label}"`);
      if (st === 'issue' && nt === '') throw fail(422, `Write what the issue is for: "${p.label}"`);
      if (st !== 'ok') ok = false;
      items.push({ label: p.label, s: st, n: mb(nt, 300) });
    }
    const status = ok ? 'passed' : 'rework';
    await mysql('INSERT INTO job_card_qc (job_card_id, level, status, checked_by, items, notes, checked_at) ' +
      `VALUES (${j.id}, ${level}, '${status}', ${q(mb(by, 120))}, ${q(phpJson(items, true))}, ${q(mb(notes, 1000))}, ${q(ymdHis(C.now()))});`);
    return { ok: true, status, msg: status === 'passed' ? `Level ${level} PASSED` : 'Saved as REWORK — fix the issues and check again' };
  });
}

// ---------------- trays and mechanics ---------------------------------------------------------------------------------------
async function tray(user, id, act) {
  mmOnly(user);
  const n = Math.floor(num(id));
  if (!(n > 0)) throw fail(404, 'No such tray.');
  await ready();
  const ts = q(ymdHis(C.now()));
  const sql = act === 'accept' ? `UPDATE tray_requests SET status='ACCEPTED', accepted_at=${ts} WHERE id=${n} AND status='PENDING';`
    : `UPDATE tray_requests SET status='DONE', done_at=${ts} WHERE id=${n} AND status='ACCEPTED';`;
  const out = (await mysql(sql + '\nSELECT ROW_COUNT();')).trim().split('\n');
  live.tick();
  if (!(Math.floor(Number(out[out.length - 1])) > 0)) throw fail(409, act === 'accept' ? 'This tray is not waiting any more.' : 'This tray is not accepted, or it is already received.');
  return { ok: true, msg: act === 'accept' ? 'Tray accepted' : 'Tray marked as received' };
}
async function addMechanic(user, b) {
  mmOnly(user);
  const name = mb(String(b.name ?? '').trim(), 100), phone = String(b.phone ?? '').trim(), address = mb(String(b.address ?? '').trim(), 300);
  if (!name) throw fail(422, 'Enter mechanic name');
  if (!/^\d{8,15}$/.test(phone)) throw fail(422, 'Enter valid phone number');
  await ready();
  const [x] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`mechanic\` WHERE phone=${q(phone)} LIMIT 1;`);
  if (x) throw fail(409, `Phone ${phone} already exists`);
  // the columns the old page fills on this table: name, phone, address, status ACTIVE, wallet 0, auth = the phone, pic ''
  await mysql('INSERT INTO `mechanic` (`name`,`phone`,`address`,`status`,`wallet`,`auth`,`pic`) VALUES (' + [name, phone, address, 'ACTIVE', '0', phone, ''].map(v => q(v)).join(',') + ');');
  live.tick();
  return { ok: true, msg: `${name} added` };
}
// Sam 18 Dec 4:53 PM IST: the owner renames a mechanic on the admin panel's Mechanics page, which asks here (this machine only):
// the billing's mechanic row gets the new name, so Sameer's lists, the Assign list, old job cards and bills show it
async function renameMechanic(id, b) {
  if (!on()) throw fail(409, 'Rename needs the job card login on the mechanic table: the owner runs bash /root/bs-erp-update.sh mechanic once.');
  const n = Math.floor(num(id)), name = mb(String(b.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(), 60);
  if (!(n > 0)) throw fail(400, 'Pick a mechanic.');
  if (Array.from(name).length < 2) throw fail(422, 'Write the new name.');
  await ready();
  const [x] = await rows(`SELECT JSON_OBJECT('id', id, 'n', CAST(name AS CHAR)) FROM \`mechanic\` WHERE id=${n} LIMIT 1;`);
  if (!x) throw fail(404, 'This mechanic is not in the billing.');
  const [d] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`mechanic\` WHERE id<>${n} AND LOWER(TRIM(name))=LOWER(${q(name)}) LIMIT 1;`);
  if (d) throw fail(409, `Another mechanic is already called ${name}.`);
  await mysql(`UPDATE \`mechanic\` SET \`name\`=${q(name)} WHERE id=${n};`);
  live.tick();
  console.log(`Mechanic #${n} renamed: ${String(x.n ?? '').trim()} -> ${name} (by ${mb(String(b.by ?? 'the owner'), 60)})`);
  return { ok: true, id: n, old: String(x.n ?? '').trim(), name };
}

// ---------------- one job card for the buttons ------------------------------------------------------------------------------
async function detail(user, id) {
  await ready();
  const j = await jcOf(id), n = j.id, mm = isMM(user), adv = advisorPoints(j);
  // Sam 11 Dec: the advisors' job card has Work done and the customer's issues too (fa: the floor buttons of an advisor)
  const fa = !mm && canSc(user), pp = !mm && !!user && user.pp === true;
  const [g, chk, bill, back] = await Promise.all([qcGet(n), mm || fa ? issuesOf(n) : [], mm || pp ? billParts(n) : [], mm || pp ? returnsOf(n) : []]);
  const fl = flowOf(j);
  const levels = levelsOf(user);
  let next = 0; for (const L of [1, 2, 3]) if (!passed(g[L])) { next = L; break; }
  const recs = {};
  for (const L of [1, 2, 3]) { const r = g[L]; recs[L] = r ? { st: String(r.st ?? ''), by: String(r.by ?? ''), at: String(r.at ?? ''), notes: String(r.notes ?? ''), items: itemsOf(r) } : null; }
  let form = null;
  if (adv.length && next && levels.includes(next)) {
    // the last check of this level (a rework): its issue notes beside the points
    const last = new Map(itemsOf(g[next]).filter(x => x.s === 'issue').map(x => [x.label, x.n]));
    const live1 = live.view(), m = live1 ? live1.mechs.find(x => x.id === Math.floor(num(j.mech))) : null;
    form = { level: next, ...QC[next], points: qcPoints(j, next, adv).map(p => ({ ...p, last: last.has(p.label) ? last.get(p.label) : null })),
      by: next === 1 ? (m ? m.n : '') : String(user.name || '') };
  }
  const I = require('./insp'), ik = I.applies(n) ? I.need(n) : null;
  const out = { on: on(), mm, fa, floor: canFloor(user), levels, flow: fl, canSc: canSc(user), insp: ik ? { n1: ik.n1, n2: ik.n2, N: ik.N } : null,
    qc: { req: adv.length > 0, adv, recs, next, form, meta: Object.fromEntries([1, 2, 3].map(L => [L, { title: QC[L].title, who: QC[L].who, when: QC[L].when }])) } };
  // a part waits for Saniya while its return is not done
  const waiting = new Set(); for (const r of back) if (r.st !== 'done') for (const x of r.names) waiting.add(x.trim().toLowerCase());
  const billed = bill.map(p => ({ ...p, back: waiting.has(p.n.trim().toLowerCase()) }));
  // the parts login: its part push, and (Sam 18 Dec) the parts of the latest bill with ↩ Return and the returns asked
  if (pp) return { ...out, pp: true, j: { id: n, ms: j.ms, st: String(j.st ?? ''), ap: String(j.ap ?? '') }, parts: billed, returns: back };
  const by = mm || fa ? issBy(n) : new Map();
  const issues = chk.map(x => { const w = by.get(Math.floor(num(x.id))); return { id: num(x.id), t: String(x.t ?? ''), st: String(x.st ?? '').trim().toLowerCase(), why: String(x.why ?? ''), at: String(x.at ?? ''),
    by: w ? String(w.by || '') : '', byAt: w ? String(w.at || '') : '' }; });
  // Service complete needs only Work done since Sam 11 Dec (the issues optional); l2 = the Level 2 check, null: no 3-level check
  const need = { wd: !!fl, marked: chk.filter(x => isMarked(x.st)).length, issues: chk.length, l2: adv.length ? passed(g[2]) : null };
  const jj = { id: n, ms: j.ms, st: String(j.st ?? ''), ap: String(j.ap ?? ''), mid: Math.floor(num(j.mech)), bid: Math.floor(num(j.bay)), due: String(j.due ?? ''), pe: num(j.pe),
    stopped: String(j.ss ?? '').trim().toUpperCase() === 'STOPPED' };
  if (fa) return { ...out, j: jj, issues, need };
  if (!mm) return out;
  // the mechanic manager's buttons: the job card, the customer's issues, the 23 points, the parts of the latest bill and their returns
  const cur = pointsOf(j);
  return { ...out, j: jj, issues, need,
    points: NJ.POINTS.map(label => { const v = cur[label]; return { label, st: v && typeof v === 'object' && NJ.POINT_ST.includes(v.status) ? v.status : 'not_checked', date: v && typeof v === 'object' && v.date ? String(v.date) : '' }; }),
    parts: billed,
    returns: back,
  };
}

// ---------------- the routes (before the panel's "read only" rule) ------------------------------------------------------------
function routes(app, requireUser) {
  const wrap = fn => (req, res) => Promise.resolve().then(() => fn(req)).then(v => res.json(v), e => {
    const status = e.status && e.status < 500 ? e.status : 500;
    if (status === 500) console.error('Mechanic manager:', e);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server.' : String(e.message).replace(/^The billing database answered:/, 'The database answered:') });
  });
  const body = req => (req.body && typeof req.body === 'object' ? req.body : {});
  const P = (url, fn) => app.post('/api/mm' + url, requireUser, wrap(req => fn(req.user, req.params.id, body(req))));
  app.get('/api/mm/jc/:id', requireUser, wrap(req => detail(req.user, req.params.id)));
  // Sam 19 Dec 2026: Saniya's list of names for a part that is not in Find Part (the box's dropdown, public/parts.js)
  app.get('/api/mm/pp-items', requireUser, wrap(() => { let items = []; try { items = require('./wf').ppItems(); } catch { /* no admin panel here */ } return { items }; }));
  P('/jc/:id/assign', assign);
  P('/jc/:id/pause', pause);
  P('/jc/:id/done', workDone);
  P('/jc/:id/again', again);
  P('/jc/:id/complete', complete);
  P('/jc/:id/estimate', estimate);
  P('/jc/:id/parts', parts);
  P('/jc/:id/return', giveBack);
  P('/jc/:id/issue', mark);
  P('/jc/:id/issue-edit', issueEdit);
  P('/jc/:id/point', point);
  P('/jc/:id/qc', qc);
  P('/tray/:id/accept', (u, id) => tray(u, id, 'accept'));
  P('/tray/:id/done', (u, id) => tray(u, id, 'done'));
  app.post('/api/mm/mechanic', requireUser, wrap(req => addMechanic(req.user, body(req))));
  // the admin panel's Rename (this machine only)
  const localOnly = req => /^(::1|127\.0\.0\.1|::ffff:127\.0\.0\.1)$/.test(String(req.socket.remoteAddress || '')) && !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'] && !req.headers.forwarded;
  app.post('/api/pub/mech-rename/:id', (req, res) => { if (!localOnly(req)) return res.status(404).type('text/plain').send('Not found.'); res.setHeader('Cache-Control', 'no-store'); return wrap(r => renameMechanic(r.params.id, body(r)))(req, res); });
}

module.exports = { on, flag, routes, autoDone, canFloor, _: { phpJson, advisorPoints, qcPoints, QC, falsy, partLine, isMarked } };
