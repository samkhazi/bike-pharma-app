// The customer app's database for the owners (Sam 2 Dec 20:22 IST: "like phpMyAdmin: see and edit anything of the customer
// app"). The app keeps its own PostgreSQL database on this server; this page (/__gate/appdb, the owners' logins only) shows
// its tables and changes their rows, with a database login that may change rows but never a table (bs_appdb: made by
// bash /root/bs-erp-update.sh, APPDB_* in this .env). Every change goes in the front door's audit list.
// psql (PostgreSQL's own command line program) asks the database: the password goes in its environment, never on a command
// line, and every command string starts with a comment line, so psql never takes it for one of its own commands.
'use strict';
const { spawn } = require('node:child_process');

const env = k => String(process.env[k] || '').trim();
const on = () => !!(env('APPDB_NAME') && env('APPDB_USER') && env('APPDB_PASS'));
const PAGE = 50;            // rows on a page
const CELL = 300;           // letters of a value in the list (the whole value opens with the row)
const err = (status, msg) => Object.assign(new Error(msg), { status });

// ---------------- psql ---------------------------------------------------------------------------------------------------
// mode 'json': one value (the query makes it JSON); 'csv': the rows as CSV (streamed to `out`); 'text': as on a terminal
function psql(sql, mode = 'json', out = null) {
  return new Promise((resolve, reject) => {
    const fmt = mode === 'text' ? ['-P', 'border=2', '-P', 'null=NULL'] : mode === 'csv' ? ['-q', '--csv'] : ['-q', '-A', '-t'];
    const child = spawn(env('PSQL_BIN') || 'psql', ['-X', '-v', 'ON_ERROR_STOP=1', '-P', 'pager=off', ...fmt, '-c', '-- bs-appdb\n' + sql], {
      env: { PATH: process.env.PATH || '/usr/bin:/bin', LANG: 'C.UTF-8', PGHOST: env('APPDB_HOST') || '127.0.0.1', PGPORT: env('APPDB_PORT') || '5432',
        PGDATABASE: env('APPDB_NAME'), PGUSER: env('APPDB_USER'), PGPASSWORD: env('APPDB_PASS'), PGCONNECT_TIMEOUT: '5',
        PGAPPNAME: 'bs-appdb', PGCLIENTENCODING: 'UTF8', PGOPTIONS: '-c statement_timeout=30000 -c lock_timeout=5000' } });
    const max = mode === 'text' ? 2e6 : 40e6;
    let n = 0, cut = false; const parts = []; let errText = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
    child.stdout.on('data', d => {
      if (out) return out.write(d);
      n += d.length; if (n > max) { cut = true; child.kill('SIGKILL'); } else parts.push(d);
    });
    child.stderr.on('data', d => { if (errText.length < 4000) errText += d; });
    child.on('error', e => { clearTimeout(timer); reject(err(503, e.code === 'ENOENT' ? 'psql is not on this server.' : e.message)); });
    child.on('close', code => {
      clearTimeout(timer);
      const text = Buffer.concat(parts).toString('utf8');
      if (code === 0 || (cut && mode === 'text')) return resolve(cut ? text + '\n… (cut: too long to show)' : text);
      reject(err(/could not connect|connection to server|password authentication|no pg_hba/i.test(errText) ? 503 : 400, why(errText) || 'The app database did not answer.'));
    });
  });
}
// the database's own words, without psql's prefixes (ERROR / DETAIL / HINT lines; never a password: psql never prints it)
const why = t => String(t).split('\n').map(l => l.replace(/^psql:(\s*error:)?\s*/, '').replace(/^(ERROR|FATAL):\s+/, '').replace(/^(DETAIL|HINT):\s+/, ''))
  .filter(l => l.trim() && !/^LINE \d+:|^\s*\^\s*$/.test(l)).slice(0, 3).join(' ').slice(0, 400);
const asJson = async sql => { const t = (await psql(sql)).trim(); return t ? JSON.parse(t) : null; };

// ---------------- names and values in SQL ---------------------------------------------------------------------------------
const qi = s => '"' + String(s).replace(/"/g, '""') + '"';
const ql = s => { if (/\0/.test(s)) throw err(400, 'A value cannot have the character NUL.'); return "'" + String(s).replace(/'/g, "''") + "'"; };
const like = s => ql('%' + String(s).replace(/[\\%_]/g, c => '\\' + c) + '%');

// the tables (kept a minute): only these names ever go into a query
let TABLES = null, TAT = 0;
async function tableNames() {
  if (TABLES && Date.now() - TAT < 60000) return TABLES;
  TABLES = await asJson(`SELECT coalesce(json_agg(c.relname ORDER BY c.relname), '[]') FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')`);
  TAT = Date.now();
  return TABLES;
}
async function tableOf(name) {
  if (!(await tableNames()).includes(name)) throw err(404, `There is no table "${String(name).slice(0, 60)}".`);
  return name;
}
const META = new Map();
async function meta(name) {
  const m = META.get(name); if (m && Date.now() - m.at < 60000) return m.v;
  const rel = ql('public.' + qi(name));
  const v = await asJson(`SELECT json_build_object(
    'cols', (SELECT json_agg(json_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'cat', ty.typcategory,
        'notnull', a.attnotnull, 'def', pg_get_expr(d.adbin, d.adrelid), 'gen', (a.attgenerated <> '' OR a.attidentity = 'a'),
        'enum', (SELECT json_agg(e.enumlabel ORDER BY e.enumsortorder) FROM pg_enum e WHERE e.enumtypid = a.atttypid)) ORDER BY a.attnum)
      FROM pg_attribute a JOIN pg_type ty ON ty.oid = a.atttypid LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE a.attrelid = ${rel}::regclass AND a.attnum > 0 AND NOT a.attisdropped),
    'pk', (SELECT json_agg(a.attname ORDER BY k.ord) FROM pg_index i CROSS JOIN LATERAL unnest(i.indkey) WITH ORDINALITY k(num, ord)
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.num WHERE i.indrelid = ${rel}::regclass AND i.indisprimary),
    'fk', (SELECT json_agg(json_build_object('col', a.attname, 'table', cf.relname, 'ref', af.attname))
      FROM pg_constraint co JOIN pg_attribute a ON a.attrelid = co.conrelid AND a.attnum = co.conkey[1]
      JOIN pg_class cf ON cf.oid = co.confrelid JOIN pg_attribute af ON af.attrelid = co.confrelid AND af.attnum = co.confkey[1]
      WHERE co.conrelid = ${rel}::regclass AND co.contype = 'f' AND cardinality(co.conkey) = 1))`);
  const out = { cols: v.cols || [], pk: v.pk || [], fk: v.fk || [] };
  META.set(name, { at: Date.now(), v: out });
  return out;
}
const colOf = (m, name) => { const c = m.cols.find(x => x.name === name); if (!c) throw err(400, `There is no column "${String(name).slice(0, 60)}".`); return c; };
// a value as the column's own type: the database checks it (a wrong date, number or JSON is refused with its reason)
const lit = (c, v) => (v === null ? 'NULL' : `${ql(v)}::${c.type}`);
function pkWhere(m, pk) {
  if (!m.pk.length) throw err(400, 'This table has no primary key, so its rows can only be read here (use SQL).');
  if (!pk || typeof pk !== 'object') throw err(400, 'Which row?');
  return m.pk.map(k => { const v = pk[k]; if (v == null) throw err(400, 'Which row?'); return `t.${qi(k)} = ${lit(colOf(m, k), String(v))}`; }).join(' AND ');
}
// the search: one column (NULL finds the empty ones) or every column
function whereOf(m, q, col) {
  q = String(q || '').trim(); if (!q) return '';
  if (col) { const c = colOf(m, col); return q.toUpperCase() === 'NULL' ? `WHERE t.${qi(c.name)} IS NULL` : `WHERE t.${qi(c.name)}::text ILIKE ${like(q)}`; }
  return `WHERE concat_ws(' ', ${m.cols.map(c => `t.${qi(c.name)}::text`).join(', ')}) ILIKE ${like(q)}`;
}
function orderOf(m, sort, dir) {
  const d = dir === 'desc' ? 'DESC' : 'ASC';
  if (sort && m.cols.some(c => c.name === sort)) return `ORDER BY t.${qi(sort)} ${d} NULLS LAST${m.pk.length ? ', ' + m.pk.map(k => 't.' + qi(k)).join(', ') : ''}`;
  if (m.cols.some(c => c.name === 'created_at')) return `ORDER BY t."created_at" DESC NULLS LAST${m.pk.length ? ', ' + m.pk.map(k => 't.' + qi(k)).join(', ') : ''}`;
  return m.pk.length ? `ORDER BY ${m.pk.map(k => 't.' + qi(k)).join(', ')}` : '';
}
// the shop's job cards (the app copies them and follows them): a change here goes back to the shop's values when that job card
// changes in the shop; one deleted in the shop goes from the app by itself (the app's bridge, BRIDGE_PRUNE)
const SHOP = { job_cards: `EXISTS (SELECT 1 FROM external_references er WHERE er.entity_type = 'job_card' AND er.system = 'old_bs' AND er.entity_id = t."id"::text)` };

// ---------------- the page's questions ------------------------------------------------------------------------------------
async function tables() {
  const names = await tableNames();
  const rows = names.length ? await asJson(`SELECT json_object_agg(t, n) FROM (VALUES ${names.map(x => `(${ql(x)}, (SELECT count(*) FROM public.${qi(x)}))`).join(', ')}) v(t, n)`) : {};
  return { db: env('APPDB_NAME'), tables: names.map(n => ({ name: n, rows: Number(rows[n] || 0) })) };
}
async function list(name, p) {
  const m = await meta(await tableOf(name));
  const where = whereOf(m, p.q, p.col), page = Math.max(1, Math.floor(Number(p.page) || 1));
  const sel = m.cols.map(c => `left(t.${qi(c.name)}::text, ${CELL}) AS ${qi(c.name)}`).concat(SHOP[name] ? [`${SHOP[name]} AS "__shop"`] : []).join(', ');
  const v = await asJson(`SELECT json_build_object('total', (SELECT count(*) FROM public.${qi(name)} t ${where}),
    'rows', coalesce((SELECT json_agg(r) FROM (SELECT ${sel} FROM public.${qi(name)} t ${where} ${orderOf(m, p.sort, p.dir)}
      LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}) r), '[]'))`);
  return { table: name, meta: m, total: Number(v.total), page, pages: Math.max(1, Math.ceil(Number(v.total) / PAGE)), per: PAGE, cell: CELL,
    shop: !!SHOP[name], rows: v.rows };
}
async function row(name, pk) {
  const m = await meta(await tableOf(name));
  const r = await asJson(`SELECT row_to_json(r) FROM (SELECT ${m.cols.map(c => `t.${qi(c.name)}::text AS ${qi(c.name)}`).join(', ')}
    FROM public.${qi(name)} t WHERE ${pkWhere(m, pk)}) r`);
  if (!r) throw err(404, 'This row is not there any more (changed or deleted).');
  return { table: name, meta: m, row: r };
}
// set: { column: value as text, or null }
function setsOf(m, set, adding) {
  if (!set || typeof set !== 'object') throw err(400, 'Nothing to save.');
  const out = [];
  for (const [k, v] of Object.entries(set)) {
    const c = colOf(m, k);
    if (c.gen) throw err(400, `"${k}" is made by the database itself.`);
    if (v !== null && typeof v !== 'string') throw err(400, `"${k}": give the value as text.`);
    out.push({ c, v });
  }
  if (!adding && !out.length) throw err(400, 'Nothing changed.');
  return out;
}
async function save(name, b, who, audit) {
  const m = await meta(await tableOf(name));
  const sets = setsOf(m, b.set, false);
  const v = await asJson(`WITH u AS (UPDATE public.${qi(name)} t SET ${sets.map(x => `${qi(x.c.name)} = ${lit(x.c, x.v)}`).join(', ')}
    WHERE ${pkWhere(m, b.pk)} RETURNING 1) SELECT json_build_object('n', (SELECT count(*) FROM u))`);
  if (Number(v.n) !== 1) throw err(409, 'This row is not there any more (changed or deleted). Open it again.');
  audit(who, `app database: changed ${name} ${pkText(m, b.pk)} (${sets.map(x => x.c.name).join(', ')})`.slice(0, 500));
  return row(name, Object.fromEntries(m.pk.map(k => [k, (sets.find(x => x.c.name === k) || {}).v ?? b.pk[k]])));
}
async function add(name, b, who, audit) {
  const m = await meta(await tableOf(name));
  const sets = setsOf(m, b.set, true);
  const r = await asJson(`WITH i AS (INSERT INTO public.${qi(name)} ${sets.length ? `(${sets.map(x => qi(x.c.name)).join(', ')}) VALUES (${sets.map(x => lit(x.c, x.v)).join(', ')})` : 'DEFAULT VALUES'}
    RETURNING ${m.pk.length ? m.pk.map(k => `${qi(k)}::text AS ${qi(k)}`).join(', ') : '1 AS "ok"'}) SELECT row_to_json(i) FROM i`);
  audit(who, `app database: added a row to ${name} ${m.pk.length ? pkText(m, r) : ''}`.slice(0, 500));
  return m.pk.length ? row(name, r) : { table: name, meta: m, row: null };
}
// a job card goes as the app's own delete takes it (app-backend services/delete-booking.ts, the root word appdelete): with its
// notifications, review, warranties, the shop's id link (so the app never copies it back) and its waiting events, in one
// transaction; its services, status history, extras and photos' rows go by themselves (ON DELETE CASCADE). A job card with a
// bill, wallet money or a referral reward stays (the database refuses it too).
const JOBDEL = w => ['notifications', 'reviews', 'warranties'].map(x => `DELETE FROM public.${x} WHERE job_card_id IN (SELECT t."id" FROM public."job_cards" t WHERE ${w});`).concat(
  `DELETE FROM public.integration_events WHERE entity_type = 'job_card' AND delivered_at IS NULL AND entity_id IN (SELECT t."id"::text FROM public."job_cards" t WHERE ${w});`,
  `DELETE FROM public.external_references WHERE entity_type = 'job_card' AND entity_id IN (SELECT t."id"::text FROM public."job_cards" t WHERE ${w});`).join('\n');
const fkWhy = e => { const x = /violates foreign key constraint "[^"]*" on table "([^"]+)"/.exec(e.message);
  if (x && /^update or delete/.test(e.message)) e.message = `Rows of ${x[1]} still use this row, so it is not deleted. Delete or change those first.`; return e; };
async function del(name, b, who, audit) {
  const m = await meta(await tableOf(name)), w = pkWhere(m, b.pk);
  if (name === 'job_cards') {
    const k = await asJson(`SELECT json_build_object('bills', (SELECT count(*) FROM public.invoices i WHERE i.job_card_id IN (SELECT t."id" FROM public."job_cards" t WHERE ${w})),
      'money', (SELECT count(*) FROM public.wallet_transactions x WHERE x.job_card_id IN (SELECT t."id" FROM public."job_cards" t WHERE ${w}))
        + (SELECT count(*) FROM public.referrals x WHERE x.rewarded_job_card_id IN (SELECT t."id" FROM public."job_cards" t WHERE ${w})))`);
    if (Number(k.bills)) throw err(409, 'This job card has a bill in the app, so it is not deleted.');
    if (Number(k.money)) throw err(409, 'This job card has wallet money or a referral reward tied to it, so it is not deleted.');
  }
  const v = await asJson(`${name === 'job_cards' ? JOBDEL(w) + '\n' : ''}WITH d AS (DELETE FROM public.${qi(name)} t WHERE ${w} RETURNING 1) SELECT json_build_object('n', (SELECT count(*) FROM d))`)
    .catch(e => { throw fkWhy(e); });
  if (Number(v.n) !== 1) throw err(409, 'This row is not there any more.');
  audit(who, `app database: deleted ${name} ${pkText(m, b.pk)}`.slice(0, 500));
  return { ok: true };
}
const pkText = (m, pk) => m.pk.map(k => `${k}=${pk && pk[k]}`).join(' ');
async function sql(b, who, audit) {
  const text = String(b.sql || '').trim();
  if (!text) throw err(400, 'Type a query.');
  if (text.length > 100000) throw err(400, 'The query is too long.');
  audit(who, `app database: SQL ${text.replace(/\s+/g, ' ')}`.slice(0, 500));
  return { out: await psql(text, 'text') };
}
async function csv(name, p, res) {
  const m = await meta(await tableOf(name));
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'content-disposition': `attachment; filename="${name}-${day}.csv"` });
  try { await psql(`SELECT * FROM public.${qi(name)} t ${whereOf(m, p.q, p.col)} ${orderOf(m, p.sort, p.dir)}`, 'csv', res); }
  catch (e) { res.write(`\n# stopped: ${e.message}\n`); }
  res.end();
}

// ---------------- App customers (/__gate/appcust) ------------------------------------------------------------------------
// Sam 11 Dec 6:43 PM IST: "in erp give me options all profiles number with open and see all vehicles and select and delete".
// Every login of the customer app by its mobile number; open one, tick its bikes, delete them from the customer's app. A bike
// goes out as with the app's own Remove (app-backend services/vehicles.ts archiveVehicle): the row is archived, not deleted,
// so its bookings, job cards, bills and service history stay, and the app's integrations get its vehicle.archived event. Not
// while a job card of it is still open (booked .. job closed), as in the app. The customer can add the same number again.
const OPEN_JC = `j.status NOT IN ('delivered', 'cancelled')`;
const IST = `AT TIME ZONE 'Asia/Kolkata'`;
const isId = x => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
const uuidOf = (x, what) => { x = String(x || '').trim().toLowerCase(); if (!isId(x)) throw err(400, `Which ${what}?`); return x; };
const mask = ph => { const d = String(ph || '').replace(/\D/g, ''); return d ? '******' + d.slice(-4) : 'no mobile'; };
async function custList(p) {
  const q = String(p.q || '').trim().slice(0, 60), page = Math.max(1, Math.floor(Number(p.page) || 1));
  const digits = q.replace(/\D/g, ''), plate = q.replace(/[^a-z0-9]/gi, '').toUpperCase(), any = [];
  if (q) {
    any.push(`c.name ILIKE ${like(q)}`);
    if (digits.length >= 3) any.push(`regexp_replace(c.phone, '[^0-9]', '', 'g') LIKE ${like(digits)}`);
    if (plate.length >= 3) any.push(`EXISTS (SELECT 1 FROM public.vehicles v WHERE v.customer_id = c.id AND v.registration_number LIKE ${like(plate)})`);
  }
  const where = `WHERE c.deleted_at IS NULL${any.length ? ` AND (${any.join(' OR ')})` : ''}`;
  const v = await asJson(`SELECT json_build_object('total', (SELECT count(*) FROM public.customers c ${where}),
    'all', (SELECT count(*) FROM public.customers c WHERE c.deleted_at IS NULL),
    'rows', coalesce((SELECT json_agg(r) FROM (SELECT c.id, c.name, c.phone, to_char(c.created_at ${IST}, 'DD Mon YYYY') AS joined,
        (SELECT count(*) FROM public.vehicles v WHERE v.customer_id = c.id AND v.archived_at IS NULL) AS bikes,
        (SELECT count(*) FROM public.vehicles v WHERE v.customer_id = c.id AND v.archived_at IS NOT NULL) AS removed,
        (SELECT string_agg(v.registration_number, ' ' ORDER BY v.created_at) FROM public.vehicles v WHERE v.customer_id = c.id AND v.archived_at IS NULL) AS plates
      FROM public.customers c ${where} ORDER BY c.created_at DESC, c.id LIMIT ${PAGE} OFFSET ${(page - 1) * PAGE}) r), '[]'))`);
  return { total: Number(v.total), all: Number(v.all), page, pages: Math.max(1, Math.ceil(Number(v.total) / PAGE)), rows: v.rows };
}
async function custOne(id) {
  id = uuidOf(id, 'customer');
  const v = await asJson(`SELECT json_build_object(
    'c', (SELECT json_build_object('id', c.id, 'name', c.name, 'phone', c.phone, 'email', c.email, 'joined', to_char(c.created_at ${IST}, 'DD Mon YYYY'))
      FROM public.customers c WHERE c.id = ${ql(id)}::uuid AND c.deleted_at IS NULL),
    'bikes', coalesce((SELECT json_agg(json_build_object('id', v.id, 'plate', v.registration_number, 'make', v.make, 'model', v.model,
        'type', v.body_type, 'colour', v.colour_name, 'year', v.make_year, 'added', to_char(v.created_at ${IST}, 'DD Mon YYYY'),
        'removed', to_char(v.archived_at ${IST}, 'DD Mon YYYY, HH12:MI AM'),
        'jobs', (SELECT count(*) FROM public.job_cards j WHERE j.vehicle_id = v.id),
        'open', (SELECT string_agg(j.number, ', ' ORDER BY j.created_at) FROM public.job_cards j WHERE j.vehicle_id = v.id AND ${OPEN_JC}))
      ORDER BY v.archived_at IS NOT NULL, v.archived_at DESC, v.created_at DESC) FROM public.vehicles v WHERE v.customer_id = ${ql(id)}::uuid), '[]'))`);
  if (!v.c) throw err(404, 'This customer is not in the app any more (the account was deleted).');
  return { customer: v.c, bikes: v.bikes };
}
// b.ids: the ticked bikes of this customer
async function custRemove(id, b, who, audit) {
  id = uuidOf(id, 'customer');
  const ids = [...new Set((Array.isArray(b && b.ids) ? b.ids : []).map(x => String(x).trim().toLowerCase()))];
  if (!ids.length) throw err(400, 'Tick the bikes to delete first.');
  if (ids.length > 50 || !ids.every(isId)) throw err(400, 'Which bikes?');
  const mine = `v.customer_id = ${ql(id)}::uuid AND v.id = ANY(ARRAY[${ids.map(ql).join(', ')}]::uuid[]) AND v.archived_at IS NULL`;
  const open = `EXISTS (SELECT 1 FROM public.job_cards j WHERE j.vehicle_id = v.id AND ${OPEN_JC})`;
  // one statement, so one transaction: the bikes go out and their events go in together
  const r = await asJson(`WITH u AS (UPDATE public.vehicles v SET archived_at = now(), updated_at = now() WHERE ${mine} AND NOT ${open}
      RETURNING v.id, v.customer_id, v.registration_number),
    e AS (INSERT INTO public.integration_events (event_type, entity_type, entity_id, payload)
      SELECT 'vehicle.archived', 'vehicle', u.id::text, jsonb_build_object('customerId', u.customer_id, 'vehicleId', u.id) FROM u RETURNING 1)
    SELECT json_build_object('done', coalesce((SELECT json_agg(u.registration_number ORDER BY u.registration_number) FROM u), '[]'),
      'events', (SELECT count(*) FROM e),
      'open', coalesce((SELECT json_agg(v.registration_number ORDER BY v.registration_number) FROM public.vehicles v WHERE ${mine} AND ${open}), '[]'),
      'phone', (SELECT c.phone FROM public.customers c WHERE c.id = ${ql(id)}::uuid))`);
  const done = r.done || [], openOnes = r.open || [];
  if (done.length) audit(who, `app customers: deleted ${done.join(', ')} from the app of ${mask(r.phone)} (archived, history kept)`.slice(0, 500));
  if (!done.length && openOnes.length) throw err(409, `${openOnes.join(', ')} still ${openOnes.length === 1 ? 'has' : 'have'} a job card open, so ${openOnes.length === 1 ? 'it is' : 'they are'} not deleted. Deliver or cancel it first.`);
  if (!done.length) throw err(409, 'These bikes are not in this customer\'s app any more. Open the customer again.');
  return { done, open: openOnes, ...(await custOne(id)) };
}

// GET/POST /__gate/api/appdb/...: the owners only (index.js checks before)
async function api(req, res, u, s, h) {
  if (!on()) throw err(503, 'The app database is not set up on this server yet: run  bash /root/bs-erp-update.sh  once.');
  const parts = u.pathname.slice('/__gate/api/appdb/'.length).split('/').map(x => { try { return decodeURIComponent(x); } catch { return ''; } });
  const m = req.method, p = Object.fromEntries(u.searchParams), who = h.idOf(s);
  if (m === 'GET' && parts[0] === 'tables') return h.json(res, 200, await tables());
  if (parts[0] === 'sql' && m === 'POST') return h.json(res, 200, await sql(await h.body(req), who, h.audit));
  if (parts[0] === 'cust') {
    if (m === 'GET' && parts.length === 1) return h.json(res, 200, await custList(p));
    if (m === 'GET' && parts.length === 2) return h.json(res, 200, await custOne(parts[1]));
    if (m === 'POST' && parts.length === 3 && parts[2] === 'remove') return h.json(res, 200, await custRemove(parts[1], await h.body(req), who, h.audit));
  }
  if (parts[0] === 't' && parts[1]) {
    const name = parts[1], act = parts[2] || '';
    if (m === 'GET' && !act) return h.json(res, 200, await list(name, p));
    if (m === 'GET' && act === 'row') { let pk; try { pk = JSON.parse(p.pk || ''); } catch { throw err(400, 'Which row?'); } return h.json(res, 200, await row(name, pk)); }
    if (m === 'GET' && act === 'csv') return csv(name, p, res);
    if (m === 'POST' && act === 'save') return h.json(res, 200, await save(name, await h.body(req, 2e6), who, h.audit));
    if (m === 'POST' && act === 'add') return h.json(res, 200, await add(name, await h.body(req, 2e6), who, h.audit));
    if (m === 'POST' && act === 'del') return h.json(res, 200, await del(name, await h.body(req), who, h.audit));
  }
  throw err(404, 'Not found.');
}

module.exports = { on, api, psql, why, qi, ql, like, _: { custList, custOne, custRemove } };
