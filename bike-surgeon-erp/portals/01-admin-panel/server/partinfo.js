// server/partinfo.js — Part names import (update 21, 30 Nov 2026).
//
// Sam (30 Nov): the Bike Surgeon inventory export goes to the catalogue side, which fills in each part's proper full name,
// its make and the vehicles it fits, from the catalogues, by its part number. That filled file comes back here, in
// Settings > Part names import (the owner only): upload it, see what would change (and download the full list), then Apply.
// Only these columns of cms_products are ever written: name, brand (the make), model (the vehicles it fits), and the part
// number (serial_no) only when the owner ticks it. Stock, MRP, net cost price, rack, discounts, GST, HSN, barcode and
// description are never touched: the login that writes (PI_DB_USER, made by  bash /root/bs-erp-update.sh partinfo) may
// change only name, brand, model and serial_no of cms_products, nothing else in the database.
// Safe by design:
//  - each row goes by its ID, and that part must still have the part number of the export (else the row is left out)
//  - every write is guarded: the part changes only if its name, brand, model and part number are still what was just read
//  - the old values are kept here (SQLite) before the first write; Undo puts them back wherever nobody changed them since
//  - nothing is written before the owner presses Apply; the reading for the preview uses the panel's read login
'use strict';
const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const db = require('./db');
const C = require('./clock');

const env = k => String(process.env[k] || '').trim();
const fail = (status, msg) => Object.assign(new Error(msg), { status });
let OB = null;
const ob = () => OB || (OB = require('./oldbill'));
const readOn = () => !!(env('OLD_DB_USER') && env('OLD_DB_BS'));
const ready = () => readOn() && !!(env('PI_DB_USER') && process.env.PI_DB_PASS);

// the columns' sizes in cms_products: name varchar(500), brand varchar(300), model text, serial_no varchar(300)
const MAX = { name: 500, brand: 300, model: 3000, pno: 300, serial: 300, src: 200 };
const LONG_NAME = 150;          // longer names may be cut on the bill print
const BATCH = 250;              // parts per transaction
const COLS = ['name', 'brand', 'model', 'serial_no'];
const WHY = {
  gone: 'Not in the ERP any more (deleted after the export)',
  moved: 'Its part number was changed after the export',
  none: 'No catalogue match (Match = none)',
  check: 'Marked check: tick "Also the check rows" to include it',
  same: 'Already the same',
  taken: 'The new part number is already on another part',
};

/* ============================== its own tables (in the panel's SQLite) ============================== */
let INIT = false;
function init() {
  if (INIT) return;
  db.get().exec(`
    CREATE TABLE IF NOT EXISTS pi_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, file TEXT NOT NULL, at INTEGER NOT NULL, who TEXT NOT NULL,
      nrows INTEGER NOT NULL, stats TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'staged', opts TEXT,
      applied_at INTEGER, applied_by TEXT, undone_at INTEGER, undone_by TEXT, result TEXT, err TEXT);
    CREATE TABLE IF NOT EXISTS pi_rows (run INTEGER NOT NULL, id INTEGER NOT NULL, serial TEXT NOT NULL, name TEXT NOT NULL,
      brand TEXT NOT NULL, model TEXT NOT NULL, pno TEXT NOT NULL, mt TEXT NOT NULL, src TEXT NOT NULL, PRIMARY KEY (run, id));
    CREATE TABLE IF NOT EXISTS pi_backup (run INTEGER NOT NULL, id INTEGER NOT NULL,
      o_name TEXT, o_brand TEXT, o_model TEXT, o_serial TEXT, n_name TEXT, n_brand TEXT, n_model TEXT, n_serial TEXT,
      done INTEGER NOT NULL DEFAULT 0, undone INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (run, id));`);
  INIT = true;
}

/* ============================== reading the uploaded file (.xlsx or .csv) ============================== */
const bad = (why = '') => fail(400, `This file could not be read as an Excel file${why ? ' (' + why + ')' : ''}. Open it in Excel, save it as .xlsx (or .csv) and upload that.`);
function unzip(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw bad();
  const count = buf.readUInt16LE(e + 10), off = buf.readUInt32LE(e + 16);
  if (count === 0xffff || off === 0xffffffff) throw bad('too big a zip');
  const files = new Map();
  let p = off;
  for (let k = 0; k < count; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw bad();
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    files.set(buf.toString('utf8', p + 46, p + 46 + nl).toLowerCase(), { flags: buf.readUInt16LE(p + 8), method: buf.readUInt16LE(p + 10),
      size: buf.readUInt32LE(p + 20), lo: buf.readUInt32LE(p + 42) });
    p += 46 + nl + xl + cl;
  }
  return name => {
    const f = files.get(String(name).toLowerCase());
    if (!f) return null;
    if (f.flags & 1) throw fail(400, 'This file has a password. Save it again without the password, then upload it.');
    if (f.lo + 30 > buf.length || buf.readUInt32LE(f.lo) !== 0x04034b50) throw bad();
    const s = f.lo + 30 + buf.readUInt16LE(f.lo + 26) + buf.readUInt16LE(f.lo + 28), data = buf.subarray(s, s + f.size);
    if (f.method === 0) return data;
    if (f.method === 8) { try { return zlib.inflateRawSync(data, { maxOutputLength: 400 * 1024 * 1024 }); } catch { throw bad(); } }
    throw bad('unknown packing');
  };
}
const cp = n => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
const xmlDec = s => s.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g, (m, d, h, n) => (d ? cp(+d) : h ? cp(parseInt(h, 16)) : { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n]))
  .replace(/_x([0-9a-fA-F]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
// the text of a shared or inline string: its <t> parts (rich text runs), not the phonetic ones
const tText = x => { let s = ''; for (const m of x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) s += m[1]; return xmlDec(s); };
const colNum = l => { let n = 0; for (const ch of l) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
function xlsx(buf) {
  const get = unzip(buf), text = n => { const b = get(n); return b ? b.toString('utf8') : null; };
  // the first sheet in the workbook's tab order, through the workbook's links
  let sheet = null;
  const wb = text('xl/workbook.xml'), rels = text('xl/_rels/workbook.xml.rels');
  const first = wb && /<(?:\w+:)?sheet\b([^>]*)>/.exec(wb), rid = first && /\s[\w]+:id="([^"]+)"/.exec(first[1]);
  if (rid && rels) {
    for (const m of rels.matchAll(/<(?:\w+:)?Relationship\b([^>]*)>/g)) {
      if ((/\bId="([^"]+)"/.exec(m[1]) || [])[1] !== rid[1]) continue;
      const t = (/\bTarget="([^"]+)"/.exec(m[1]) || [])[1] || '';
      sheet = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
    }
  }
  let xml = sheet && text(sheet);
  if (!xml) xml = text('xl/worksheets/sheet1.xml');
  if (!xml) throw bad('no sheet');
  const ss = [], sst = text('xl/sharedStrings.xml');
  if (sst) for (const m of sst.matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) ss.push(m[1] == null ? '' : tText(m[1]));
  const out = [];
  for (const rm of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row = [];
    let pos = 0;
    if (rm[1]) for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const at = cm[1], body = cm[2] || '', r = /\br="([A-Z]+)\d*"/.exec(at), t = (/\bt="([^"]*)"/.exec(at) || [])[1] || 'n';
      const col = r ? colNum(r[1]) : pos;
      pos = col + 1;
      if (col > 200) continue;
      let v = '';
      if (t === 'inlineStr') v = tText(body);
      else {
        const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body), raw = vm ? xmlDec(vm[1]) : '';
        v = t === 's' ? ss[Number(raw)] ?? '' : t === 'e' ? '' : raw;
      }
      row[col] = v;
    }
    out.push(Array.from(row, x => x ?? ''));
  }
  return out;
}
function csvRows(text) {
  const nl = text.search(/\r?\n/), head = nl < 0 ? text : text.slice(0, nl);
  const delim = [',', ';', '\t'].map(d => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && cell === '') { q = true; continue; }
    if (c === delim) { row.push(cell); cell = ''; continue; }
    if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; continue; }
    cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function readTable(buf) {
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50) return xlsx(buf);
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0xe011cfd0) throw fail(400, 'This is an old Excel file (.xls). Open it in Excel, save it as .xlsx, then upload that.');
  let text;
  if (buf[0] === 0xff && buf[1] === 0xfe) text = buf.subarray(2).toString('utf16le');
  else text = buf.toString('utf8').replace(/^﻿/, '');
  if (text.includes('\u0000') || !/[,;\t]/.test(text.slice(0, 4000))) throw bad();
  return csvRows(text);
}

/* ============================== the columns of the file ============================== */
function colOf(h) {
  const k = String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!k) return null;
  if (/^(id|productid|itemid|partid)$/.test(k)) return 'id';
  if (/^(old)?(serialno|serialnumber|serial|partno|partnumber)$/.test(k)) return 'serial';
  if (/^(new|correct|proper)(full)?(proper)?(part)?name/.test(k) || /^(propername|fullname)$/.test(k)) return 'name';
  if (/^(new|correct)(brand|make)/.test(k)) return 'brand';
  if (/^(new|correct)(model|fits|vehicle|suitable)/.test(k) || /^(fits|fitsvehicles|suitablevehicles|suitablefor)$/.test(k)) return 'model';
  if (/^(new|correct)(partno|partnumber|serialno|serialnumber|serial)/.test(k)) return 'pno';
  if (/^(match|matched|matchtype|confidence)$/.test(k)) return 'match';
  if (/^(source|matchsource|catalogue|from)$/.test(k)) return 'src';
  return null;
}
function findHead(table) {
  let plain = false;
  for (let i = 0; i < Math.min(table.length, 10); i++) {
    const cols = {};
    (table[i] || []).forEach((h, n) => { const k = colOf(h); if (k && cols[k] === undefined) cols[k] = n; });
    if (cols.id === undefined) continue;
    if (['name', 'brand', 'model', 'pno'].some(k => cols[k] !== undefined)) {
      if (cols.serial === undefined) throw fail(400, 'The file needs the Serial No column (the part number of the export): each row is checked against the right part with it.');
      return { head: i, cols };
    }
    plain = true;
  }
  if (plain) throw fail(400, 'This file has no New Name, New Brand or New Model column: it looks like the plain inventory export. Upload the file the catalogue side filled in.');
  throw fail(400, 'No ID column was found in the first rows of this file. Upload the filled inventory file (one row per part, with its ID).');
}
const ws = v => String(v ?? '').replace(/[\u0000-\u001f\u007f​﻿]/g, ' ').replace(/\s+/g, ' ').trim();
const toId = v => { const m = /^\s*(\d{1,10})(?:\.0+)?\s*$/.exec(String(v ?? '')); const n = m ? Number(m[1]) : 0; return n > 0 && n <= 2147483647 ? n : 0; };
const mtOf = v => { const s = ws(v).toLowerCase(); return /^(none|no|nomatch|not ?found|-)$/.test(s) ? 'none' : /^(check|maybe|\?|unsure|doubt)/.test(s) ? 'check' : 'sure'; };

/* ============================== upload (in parts) and staging ============================== */
const UPS = new Map();
const UP_MAX = 40 * 1024 * 1024, PART_MAX = 1024 * 1024;
function body(req) {
  return new Promise((resolve, reject) => {
    if (Buffer.isBuffer(req.body)) return resolve(req.body);
    if (req.readableEnded || req._body) return reject(fail(400, 'Send the file as it is (application/octet-stream).'));
    let n = 0;
    const parts = [];
    req.on('data', d => { n += d.length; if (n <= PART_MAX) parts.push(d); });
    req.on('end', () => (n > PART_MAX ? reject(fail(413, 'A part of the file was too big.')) : resolve(Buffer.concat(parts))));
    req.on('error', reject);
  });
}
function upload(me, q, buf) {
  init();
  for (const [k, u] of UPS) if (Date.now() - u.at > 30 * 60000) UPS.delete(k);
  const part = Number(q.part), last = String(q.last) === '1';
  if (!Number.isInteger(part) || part < 0 || part > 100) throw fail(400, 'Bad file part.');
  let id = String(q.up || ''), u;
  if (part === 0) {
    id = crypto.randomBytes(9).toString('hex');
    u = { parts: [], size: 0, name: ws(q.name).slice(0, 120) || 'file', at: Date.now(), who: me.id };
    UPS.set(id, u);
  } else {
    u = UPS.get(id);
    if (!u || u.who !== me.id || u.parts.length !== part) { UPS.delete(id); throw fail(409, 'The upload stopped in between. Pick the file again.'); }
  }
  u.size += buf.length;
  if (u.size > UP_MAX) { UPS.delete(id); throw fail(413, 'The file is too big (more than 40 MB).'); }
  u.parts.push(buf);
  u.at = Date.now();
  if (!last) return { up: id, got: u.parts.length };
  UPS.delete(id);
  return stage(me, u.name, readTable(Buffer.concat(u.parts)));
}
function stage(me, file, table) {
  const { head, cols } = findHead(table);
  const rows = [], seen = new Set(), st = { rows: 0, sure: 0, check: 0, none: 0, name: 0, brand: 0, model: 0, pno: 0, dup: 0, noId: 0, cut: 0,
    has: Object.keys(cols).filter(k => k !== 'id') };
  const cell = (r, k) => (cols[k] === undefined ? '' : r[cols[k]]);
  const val = (r, k) => { const s = ws(cell(r, k)); if (s.length > MAX[k]) { st.cut++; return s.slice(0, MAX[k]); } return s; };
  for (let i = head + 1; i < table.length; i++) {
    const r = table[i];
    if (!r || !r.some(c => ws(c))) continue;
    const id = toId(cell(r, 'id'));
    if (!id) { st.noId++; continue; }
    if (seen.has(id)) { st.dup++; continue; }
    seen.add(id);
    const x = { id, serial: val(r, 'serial'), name: val(r, 'name'), brand: val(r, 'brand'), model: val(r, 'model'), pno: val(r, 'pno'),
      mt: cols.match === undefined ? 'sure' : mtOf(cell(r, 'match')), src: val(r, 'src') };
    rows.push(x);
    st[x.mt]++;
    for (const k of ['name', 'brand', 'model', 'pno']) if (x[k]) st[k]++;
  }
  st.rows = rows.length;
  if (!rows.length) throw fail(400, 'No row of this file has an ID.');
  if (!st.name && !st.brand && !st.model && !st.pno) throw fail(400, 'The New Name, New Brand and New Model columns of this file are all empty.');
  const run = db.tx(() => {
    // a file uploaded before and never applied is dropped (an applied one stays, for its Undo)
    for (const r of db.all("SELECT id FROM pi_runs WHERE status = 'staged'")) { db.run('DELETE FROM pi_rows WHERE run = ?', r.id); db.run('DELETE FROM pi_runs WHERE id = ?', r.id); }
    const id = Number(db.run('INSERT INTO pi_runs (file, at, who, nrows, stats) VALUES (?, ?, ?, ?, ?)', file, Date.now(), String(me.name || ''), rows.length, JSON.stringify(st)).lastInsertRowid);
    const ins = db.get().prepare('INSERT INTO pi_rows (run, id, serial, name, brand, model, pno, mt, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    for (const x of rows) ins.run(id, x.id, x.serial, x.name, x.brand, x.model, x.pno, x.mt, x.src);
    return id;
  });
  return { run };
}

/* ============================== the plan: what each row would change ============================== */
// the parts as they are now: id -> { n: name, b: brand, m: model, s: serial_no } (the read login)
async function current() {
  let out;
  try { out = await ob().run('bs', "SELECT JSON_OBJECT('i', id, 'n', name, 'b', brand, 'm', model, 's', serial_no) FROM cms_products"); }
  catch (e) { throw fail(424, 'The parts could not be read from the database: ' + String(e.message).slice(0, 160)); }
  const map = new Map();
  for (const l of out.split('\n')) {
    if (!l.trim()) continue;
    let o;
    try { o = JSON.parse(l); } catch { continue; }
    const id = Number(o.i);
    if (id > 0) map.set(id, { n: o.n == null ? null : String(o.n), b: o.b == null ? null : String(o.b), m: o.m == null ? null : String(o.m), s: o.s == null ? null : String(o.s) });
  }
  if (!map.size) throw fail(424, 'No part could be read from the database.');
  return map;
}
const pk = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const sameNo = (a, b) => { const x = pk(a), y = pk(b); return x === y || (/^\d+$/.test(x) && /^\d+$/.test(y) && x.replace(/^0+/, '') === y.replace(/^0+/, '')); };
const optsOf = o => ({ name: o.name !== false && o.name !== '0', brand: o.brand !== false && o.brand !== '0', model: o.model !== false && o.model !== '0',
  pno: o.pno === true || o.pno === '1', check: o.check === true || o.check === '1' });
function plan(rows, cur, o) {
  const byNo = new Map(), given = new Set();
  for (const [id, c] of cur) { const k = pk(c.s); if (k) { if (!byNo.has(k)) byNo.set(k, id); else if (byNo.get(k) !== id) byNo.set(k, -1); } }
  return rows.map(r => {
    const c = cur.get(r.id), e = { r, c, set: {}, why: '', taken: 0 };
    if (!c) e.why = 'gone';
    else if (!sameNo(r.serial, c.s)) e.why = 'moved';
    else if (r.mt === 'none') e.why = 'none';
    else if (r.mt === 'check' && !o.check) e.why = 'check';
    else {
      if (o.name && r.name && r.name !== ws(c.n)) e.set.name = r.name;
      if (o.brand && r.brand && r.brand !== ws(c.b)) e.set.brand = r.brand;
      if (o.model && r.model && r.model !== ws(c.m)) e.set.model = r.model;
      if (o.pno && r.pno && !sameNo(r.pno, c.s)) {
        const k = pk(r.pno), other = byNo.get(k);
        if (!k || given.has(k) || (other !== undefined && other !== r.id)) e.taken = other > 0 ? other : -1;
        else { e.set.serial_no = r.pno; given.add(k); }
      }
      if (!Object.keys(e.set).length) e.why = e.taken ? 'taken' : 'same';
    }
    return e;
  });
}
function counts(list) {
  const k = { rows: list.length, change: 0, name: 0, brand: 0, model: 0, serial_no: 0, long: 0, gone: 0, moved: 0, none: 0, check: 0, same: 0, taken: 0 };
  for (const e of list) {
    if (e.taken) k.taken++;
    if (e.why) { if (e.why !== 'taken') k[e.why]++; continue; }
    k.change++;
    for (const c of Object.keys(e.set)) k[c]++;
    if (e.set.name && e.set.name.length > LONG_NAME) k.long++;
  }
  return k;
}
const rowsOf = run => db.all('SELECT id, serial, name, brand, model, pno, mt, src FROM pi_rows WHERE run = ? ORDER BY id', run);
function getRun(id) {
  init();
  const r = Number.isInteger(id) && id > 0 ? db.one('SELECT * FROM pi_runs WHERE id = ?', id) : null;
  if (!r) throw fail(404, 'This upload is not here any more. Upload the file again.');
  if ((r.status === 'applying' || r.status === 'undoing') && !(JOB && JOB.run === r.id)) r.status = r.status === 'applying' ? 'failed' : 'applied';   // stopped by a restart
  return r;
}
const when = ms => { if (!ms) return ''; const d = new Date(Number(ms)); return `${C.dmy(d)} ${C.clock(d)}`; };
const jp = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
const runInfo = r => ({ id: r.id, file: r.file, at: when(r.at), who: r.who, rows: r.nrows, stats: jp(r.stats, {}), status: r.status, opts: jp(r.opts, null),
  applied: when(r.applied_at), appliedBy: r.applied_by || '', undone: when(r.undone_at), undoneBy: r.undone_by || '', result: jp(r.result, null), err: r.err || '' });
const show = e => ({ id: e.r.id, part: e.c ? String(e.c.s ?? '') : e.r.serial, old: e.c ? { name: e.c.n ?? '', brand: e.c.b ?? '', model: e.c.m ?? '', serial_no: e.c.s ?? '' } : null,
  set: e.set, why: e.why ? WHY[e.why] : '', taken: e.taken, mt: e.r.mt, src: e.r.src });

async function preview(runId, q) {
  const run = getRun(runId), o = optsOf(q || {});
  const list = plan(rowsOf(run.id), await current(), o);
  return { run: runInfo(run), opts: o, counts: counts(list), ready: ready(),
    sample: list.filter(e => !e.why).slice(0, 60).map(show),
    left: list.filter(e => e.why === 'moved' || e.why === 'gone' || e.taken).slice(0, 20).map(show) };
}
// every row of the file and what happens to it (opens in Excel)
const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
async function changesCsv(runId, q) {
  const run = getRun(runId), list = plan(rowsOf(run.id), await current(), optsOf(q || {}));
  const lines = [['ID', 'Part no now', 'What happens', 'Name now', 'New name', 'Brand now', 'New brand', 'Model now', 'New model', 'New part no', 'Match', 'Source']];
  for (const e of list) {
    const c = e.c || {}, s = e.set;
    const what = e.why ? WHY[e.why] + (e.taken > 0 ? ` (ID ${e.taken})` : '') : 'Changes: ' + Object.keys(s).map(k => (k === 'serial_no' ? 'part no' : k)).join(', ') + (e.taken ? '; part no not changed: already on another part' + (e.taken > 0 ? ` (ID ${e.taken})` : '') : '');
    lines.push([e.r.id, c.s ?? e.r.serial, what, c.n ?? '', s.name ?? '', c.b ?? '', s.brand ?? '', c.m ?? '', s.model ?? '', s.serial_no ?? '', e.r.mt, e.r.src]);
  }
  return { name: `part-names-import-${run.id}.csv`, text: '﻿' + lines.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n' };
}

/* ============================== writing (the part names login) ============================== */
function mysql(sql) {
  const args = ['-h', env('OLD_DB_HOST') || '127.0.0.1', '-P', env('OLD_DB_PORT') || '3306', '-u', env('PI_DB_USER'),
    '--batch', '--raw', '--skip-column-names', '--default-character-set=utf8mb4',
    ...(env('OLD_DB_PUBKEY') === '0' ? [] : ['--get-server-public-key']), env('OLD_DB_BS')];
  return new Promise((resolve, reject) => {
    const ch = execFile(env('MYSQL_BIN') || 'mysql', args, { env: { ...process.env, MYSQL_PWD: process.env.PI_DB_PASS || '' }, maxBuffer: 64 * 1024 * 1024, timeout: 120000 },
      (e, out, errOut) => (e ? reject(fail(424, 'The database answered: ' + String(errOut || e.message).replace(/\s+/g, ' ').trim().slice(0, 220))) : resolve(out)));
    ch.stdin.on('error', () => { /* the program ended first: its error comes above */ });
    ch.stdin.end(sql);
  });
}
let MODE = null;
const ESC = { '\0': '\\0', '\n': '\\n', '\r': '\\r', '\x1a': '\\Z', '\\': '\\\\', "'": "\\'", '"': '\\"' };
const esc = v => (/NO_BACKSLASH_ESCAPES/i.test(MODE || '') ? String(v).replace(/\0/g, '').replace(/'/g, "''") : String(v).replace(/[\0\n\r\x1a\\'"]/g, c => ESC[c]));
const q = v => (v == null ? 'NULL' : `'${esc(v)}'`);
const guard = v => COLS.map(k => `\`${k}\` <=> ${q(v[k])}`).join(' AND ');
// each part: UPDATE ... WHERE id = N AND (its four columns are still as read); then its ROW_COUNT(): 1 = written
async function writeBatch(items) {
  const sql = ['START TRANSACTION;', ...items.map(x => `UPDATE cms_products SET ${Object.entries(x.set).map(([k, v]) => `\`${k}\` = ${q(v)}`).join(', ')} WHERE id = ${x.id} AND ${guard(x.was)};\nSELECT ${x.id}, ROW_COUNT();`), 'COMMIT;'].join('\n') + '\n';
  const out = await mysql(sql), ok = new Set();
  for (const l of out.split('\n')) { const [a, b] = l.trim().split('\t'); if (Number(b) === 1) ok.add(Number(a)); }
  return ok;
}
const four = c => ({ name: c.n, brand: c.b, model: c.m, serial_no: c.s });
const same4 = (c, n) => c.n === n.name && c.b === n.brand && c.m === n.model && c.s === n.serial_no;

let JOB = null;
function job() { return JOB ? { kind: JOB.kind, run: JOB.run, done: JOB.done, total: JOB.total, written: JOB.written, kept: JOB.kept } : null; }
async function work(kind, run, items, after) {
  let err = '';
  try {
    if (MODE === null) MODE = (await mysql('SELECT @@SESSION.sql_mode;')).trim();
    for (let i = 0; i < items.length; i += BATCH) {
      const part = items.slice(i, i + BATCH), ok = await writeBatch(part);
      db.tx(() => { for (const x of part) if (ok.has(x.id)) after(x); });
      JOB.done = i + part.length; JOB.written += ok.size; JOB.kept += part.length - ok.size;
    }
  } catch (e) { err = String(e.message || e).slice(0, 300); console.error('part names:', err); }
  const res = { total: items.length, written: JOB.written, kept: JOB.kept };
  return { err, res };
}

async function apply(me, runId, b) {
  if (!ready()) throw fail(409, 'Not switched on yet: run once on the server  bash /root/bs-erp-update.sh partinfo');
  if (JOB) throw fail(409, 'An import is running. Wait until it ends.');
  const run = getRun(runId);
  if (run.status !== 'staged' && run.status !== 'failed') throw fail(409, run.status === 'applied' ? 'This file is applied already. To change more (check rows, part numbers), upload it again.' : 'This file was undone. Upload it again to apply it.');
  const newer = db.one("SELECT id FROM pi_runs WHERE id > ? AND status IN ('applied', 'failed', 'applying', 'undoing')", run.id);
  if (newer) throw fail(409, 'A newer file was applied after this one. Upload this file again to apply it.');
  const o = optsOf(b || {});
  JOB = { kind: 'apply', run: run.id, done: 0, total: 0, written: 0, kept: 0 };
  let items;
  try {
    const list = plan(rowsOf(run.id), await current(), o).filter(e => !e.why);
    if (!list.length) throw fail(409, 'Nothing would change with these ticks.');
    items = list.map(e => ({ id: e.r.id, was: four(e.c), set: e.set, now: { ...four(e.c), ...e.set } }));
    JOB.total = items.length;
    // the old values first, for Undo (a part written before by this file keeps its first old values)
    db.tx(() => {
      const keep = db.get().prepare(`INSERT INTO pi_backup (run, id, o_name, o_brand, o_model, o_serial, n_name, n_brand, n_model, n_serial) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(run, id) DO UPDATE SET o_name = excluded.o_name, o_brand = excluded.o_brand, o_model = excluded.o_model, o_serial = excluded.o_serial,
          n_name = excluded.n_name, n_brand = excluded.n_brand, n_model = excluded.n_model, n_serial = excluded.n_serial WHERE pi_backup.done = 0`);
      for (const x of items) keep.run(run.id, x.id, x.was.name, x.was.brand, x.was.model, x.was.serial_no, x.now.name, x.now.brand, x.now.model, x.now.serial_no);
      db.run("UPDATE pi_runs SET status = 'applying', opts = ?, applied_at = ?, applied_by = ?, err = NULL WHERE id = ?", JSON.stringify(o), Date.now(), String(me.name || ''), run.id);
    });
  } catch (e) { JOB = null; throw e; }
  const mark = db.get().prepare('UPDATE pi_backup SET done = 1 WHERE run = ? AND id = ?');
  work('apply', run.id, items, x => mark.run(run.id, x.id)).then(({ err, res }) => {
    res.written = (db.one('SELECT COUNT(*) AS n FROM pi_backup WHERE run = ? AND done = 1', run.id) || {}).n || 0;   // with a first try before a stop
    db.run('UPDATE pi_runs SET status = ?, result = ?, err = ? WHERE id = ?', err ? 'failed' : 'applied', JSON.stringify(res), err || null, run.id);
  }).catch(e => console.error('part names:', e.message)).finally(() => { JOB = null; });
  return { started: true, total: items.length, job: job() };
}

async function undo(me, runId) {
  if (!ready()) throw fail(409, 'Not switched on yet: run once on the server  bash /root/bs-erp-update.sh partinfo');
  if (JOB) throw fail(409, 'An import is running. Wait until it ends.');
  const run = getRun(runId);
  if (run.status !== 'applied' && run.status !== 'failed') throw fail(409, 'Only an applied file can be undone.');
  const newer = db.one("SELECT id, file FROM pi_runs WHERE id > ? AND status IN ('applied', 'failed', 'applying', 'undoing')", run.id);
  if (newer) throw fail(409, `Undo the newer file first (${newer.file}).`);
  JOB = { kind: 'undo', run: run.id, done: 0, total: 0, written: 0, kept: 0 };
  let items, changed = 0;
  try {
    const cur = await current(), back = db.all('SELECT * FROM pi_backup WHERE run = ? AND undone = 0', run.id);
    items = [];
    for (const k of back) {
      const c = cur.get(k.id), n = { name: k.n_name, brand: k.n_brand, model: k.n_model, serial_no: k.n_serial }, o = { name: k.o_name, brand: k.o_brand, model: k.o_model, serial_no: k.o_serial };
      if (!c || !same4(c, n)) { if (k.done) changed++; continue; }   // changed since (in the ERP or by hand): left as it is
      const set = {};
      for (const f of COLS) if (o[f] !== n[f]) set[f] = o[f];
      if (Object.keys(set).length) items.push({ id: k.id, was: n, set });
    }
    JOB.total = items.length;
    db.run("UPDATE pi_runs SET status = 'undoing' WHERE id = ?", run.id);
  } catch (e) { JOB = null; throw e; }
  const mark = db.get().prepare('UPDATE pi_backup SET undone = 1 WHERE run = ? AND id = ?');
  work('undo', run.id, items, x => mark.run(run.id, x.id)).then(({ err, res }) => {
    const r = { ...(jp((db.one('SELECT result FROM pi_runs WHERE id = ?', run.id) || {}).result, {}) || {}), undo: { ...res, changed } };
    db.run('UPDATE pi_runs SET status = ?, result = ?, err = ?, undone_at = ?, undone_by = ? WHERE id = ?', err ? 'applied' : 'undone', JSON.stringify(r), err ? 'Undo stopped: ' + err : null,
      Date.now(), String(me.name || ''), run.id);
  }).catch(e => console.error('part names:', e.message)).finally(() => { JOB = null; });
  return { started: true, total: items.length, changed, job: job() };
}

function state() {
  init();
  const runs = db.all("SELECT * FROM pi_runs ORDER BY id DESC LIMIT 8").map(r => runInfo(getRun(r.id)));
  return { ready: ready(), read: readOn(), login: ready() ? env('PI_DB_USER') : '', backup: ready() ? env('PI_BACKUP').replace(/^"|"$/g, '') : '', job: job(), runs };
}

module.exports = { state, body, upload, preview, changesCsv, apply, undo, ready,
  _t: { readTable, findHead, plan, counts, sameNo, colOf, csvRows } };
