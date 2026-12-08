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
const levelsOf = u => (!u ? [] : u.role === 'owner' ? [1, 2, 3] : u.mech ? [1, 2] : isAdv(u) ? [3] : []);
// Service complete: the service advisors, Sultan and the owners (Sam 8 Dec 6:45 PM IST), not the mechanic manager, the parts,
// pickup or follow-up logins
const canSc = u => isAdv(u) && !u.pick && !u.fu;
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
async function workDone(user, id) {
  mmOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), mid = Math.floor(num(j.mech));
    if (j.ms === 'c' || j.ms === 'n') throw fail(409, `Job card #${j.id} is already closed.`);
    if (!(mid > 0)) throw fail(409, 'Give a mechanic first.');
    if (flowOf(j)) throw fail(409, 'Work done is already saved for this job card.');
    if (j.ms !== 'o' && j.ms !== 's') throw fail(409, `Job card #${j.id} is not in work.`);
    // what Pause writes (a paused job card gets its completed_at again: the work finished now)
    const ts = ymdHis(C.now());
    await mysql(`START TRANSACTION;\nUPDATE \`job_card\` SET \`stream_status\`='STOPPED', \`status\`='STREAM_STOPPED', \`completed_at\`=${q(ts)} WHERE id=${j.id};\n` +
      `UPDATE \`mechanic\` SET \`status\`='ACTIVE' WHERE id=${mid} AND (SELECT COUNT(*) FROM \`job_card\` WHERE mechanic_id=${mid} AND status IN ('ONGOING','STREAM_STOPPED') AND id!=${j.id}) = 0;\n` +
      'COMMIT;');
    flow.workDone(j.id, mb(String(user.name || ''), 80), C.stamp(C.now()), ts);
    return { ok: true, msg: 'Work done. The live view stopped and the mechanic is free. Now mark the customer\'s issues.' };
  });
}
async function again(user, id) {
  mmOnly(user);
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
async function complete(user, id) {
  if (!canSc(user)) throw fail(403, 'Service complete is marked by the service advisors.');
  return one(id, async () => {
    const j = await jcOf(id), st = flowOf(j);
    if (j.ms !== 's' || !st) throw fail(409, 'Mark Work done first.');
    if (st.sc) throw fail(409, 'Service complete is already saved for this job card.');
    const iss = await issuesOf(j.id), marked = iss.filter(x => isMarked(x.st)).length;
    if (marked < iss.length) throw fail(409, `Mark every customer issue first: ${marked} of ${iss.length} marked.`);
    // Sam 8 Dec 6:02 PM IST: the bike check (check 2, server/insp.js) and the Level 2 check are optional, nothing waits for them
    const now = C.now();
    flow.complete(j.id, mb(String(user.name || ''), 80), C.stamp(now));
    // the customer's app (as the Service Started message): the job card's phone, its customer (else 0); the job card number in
    // the text is how the customer app's bridge finds its booking
    let warn = '';
    try {
      const phone = j.ph === null || j.ph === undefined ? '' : String(j.ph);
      let uid = 0;
      if (!falsy(phone)) { const [u] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`user\` WHERE userphone=${q(phone)} ORDER BY id LIMIT 1;`); if (u) uid = Math.floor(num(u.id)); }
      const veh = plateOf(j);
      await mysql('INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES (' +
        `${q('✅ Service Complete — ' + veh)}, ${q(`Your bike ${veh} service is complete at Bike Surgeon (job card #${j.id}). Our advisor does the final check, then the bill comes.`)}, ` +
        `'new', ${q(ymdHis(now))}, ${q(uid)}, ${q(phone)});`);
    } catch (e) { warn = 'Service complete is saved, but the customer\'s app message could not be saved.'; console.error('Mechanic manager, app message:', e.message); }
    return { ok: true, msg: 'Service complete. The customer\'s app shows it.', warn };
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
async function billParts(n) {
  const r = await rows(`SELECT ${J({ id: 'ii.id', n: "COALESCE(p.name,'Item')", pn: "COALESCE(p.serial_no,'-')", q: 'ii.qty' })} FROM \`invoice_items\` ii LEFT JOIN \`cms_products\` p ` +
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
  mmOnly(user);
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
async function mark(user, id, b) {
  mmOnly(user);
  return one(id, async () => {
    const j = await jcOf(id), item = Math.floor(num(b.item)), st = b.status === 'done' ? 'done' : 'not_done', why = String(b.reason ?? '').trim();
    if (!(item > 0)) throw fail(422, 'Pick the issue.');
    if (st === 'not_done' && !why) throw fail(422, 'Enter reason for not done');
    // no Done / Not done while the bike is still being worked on (a completed job card can still be marked)
    if (!(Math.floor(num(j.mech)) > 0)) throw fail(409, 'Give a mechanic first.');
    if (j.ms !== 'c' && !flowOf(j)) throw fail(409, 'Mark the issues after Work done: the bike is still being worked on.');
    const [x] = await rows(`SELECT JSON_OBJECT('id', id) FROM \`job_card_checklist\` WHERE id=${item} AND job_card_id=${j.id};`);
    if (!x) throw fail(404, 'This issue is not on this job card.');
    await mysql(`UPDATE job_card_checklist SET status='${st}', reason=${q(mb(why, 500))}, updated_at=${q(ymdHis(C.now()))} WHERE id=${item} AND job_card_id=${j.id};`);
    return { ok: true, msg: st === 'done' ? 'Marked done.' : 'Marked not done.' };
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

// ---------------- one job card for the buttons ------------------------------------------------------------------------------
async function detail(user, id) {
  await ready();
  const j = await jcOf(id), n = j.id, mm = isMM(user), adv = advisorPoints(j);
  const [g, chk, bill, back] = await Promise.all([qcGet(n), mm ? issuesOf(n) : [], mm ? billParts(n) : [], mm ? returnsOf(n) : []]);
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
  const out = { on: on(), mm, levels, flow: fl, canSc: canSc(user), insp: ik ? { n1: ik.n1, n2: ik.n2, N: ik.N } : null,
    qc: { req: adv.length > 0, adv, recs, next, form, meta: Object.fromEntries([1, 2, 3].map(L => [L, { title: QC[L].title, who: QC[L].who, when: QC[L].when }])) } };
  // the parts login: only its part push
  if (!mm && user && user.pp) return { ...out, pp: true, j: { id: n, ms: j.ms, st: String(j.st ?? ''), ap: String(j.ap ?? '') } };
  if (!mm) return out;
  // the mechanic manager's buttons: the job card, the customer's issues, the 23 points, the parts of the latest bill and their returns
  const cur = pointsOf(j);
  const waiting = new Set(); for (const r of back) if (r.st !== 'done') for (const x of r.names) waiting.add(x.trim().toLowerCase());
  return { ...out,
    j: { id: n, ms: j.ms, st: String(j.st ?? ''), ap: String(j.ap ?? ''), mid: Math.floor(num(j.mech)), bid: Math.floor(num(j.bay)), due: String(j.due ?? ''), pe: num(j.pe),
      stopped: String(j.ss ?? '').trim().toUpperCase() === 'STOPPED' },
    issues: chk.map(x => ({ id: num(x.id), t: String(x.t ?? ''), st: String(x.st ?? '').trim().toLowerCase(), why: String(x.why ?? ''), at: String(x.at ?? '') })),
    // Service complete needs: Work done and every issue marked; l2 = the Level 2 check (optional since 8 Dec), null: no 3-level check
    need: { wd: !!fl, marked: chk.filter(x => isMarked(x.st)).length, issues: chk.length, l2: adv.length ? passed(g[2]) : null },
    points: NJ.POINTS.map(label => { const v = cur[label]; return { label, st: v && typeof v === 'object' && NJ.POINT_ST.includes(v.status) ? v.status : 'not_checked', date: v && typeof v === 'object' && v.date ? String(v.date) : '' }; }),
    parts: bill.map(p => ({ ...p, back: waiting.has(p.n.trim().toLowerCase()) })),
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
  P('/jc/:id/assign', assign);
  P('/jc/:id/pause', pause);
  P('/jc/:id/done', workDone);
  P('/jc/:id/again', again);
  P('/jc/:id/complete', complete);
  P('/jc/:id/estimate', estimate);
  P('/jc/:id/parts', parts);
  P('/jc/:id/return', giveBack);
  P('/jc/:id/issue', mark);
  P('/jc/:id/point', point);
  P('/jc/:id/qc', qc);
  P('/tray/:id/accept', (u, id) => tray(u, id, 'accept'));
  P('/tray/:id/done', (u, id) => tray(u, id, 'done'));
  app.post('/api/mm/mechanic', requireUser, wrap(req => addMechanic(req.user, body(req))));
}

module.exports = { on, flag, routes, _: { phpJson, advisorPoints, qcPoints, QC, falsy, partLine, isMarked } };
