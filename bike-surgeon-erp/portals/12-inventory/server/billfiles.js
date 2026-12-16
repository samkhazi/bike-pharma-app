// Sam 4 Dec 2026 (inventory restructure, point 5): the vendor bill's photos or PDF that the cashier (Misba) picks on Upload
// vendor bill stay with the bill: every page, full quality, exactly as picked, up to 6 files. "Bill photo" opens them for the
// owner, the manager (Ganesh), the accountant, the supervisor (Nagaraj) and the cashier; the counters never see them.
// "Add bill photo" adds them to a bill typed by hand or an older bill. Only vendor bills change: customers' photos and
// part-number scans are still never kept.
// The files are in BILL_DIR (else <the database's folder>/bills), named b<bill>-<time><random>.<ext>; front-door/tools/
// bill-delete.js takes them out with the test bills.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./db');
const inv = require('./inv');

const { fail, stamp, audit } = inv;
const VIEW = ['owner', 'manager', 'accountant', 'supervisor', 'cashier'];
const MAX = 6, MAX_BYTES = 8 * 1024 * 1024;
// always a full path (Sam 16 Dec 12:40 PM IST: Nagaraj and Ganesh got an error, not the bill photo; DB_FILE or BILL_DIR in .env
// may be written as data/inventory.db, and a short path like that was refused when the photo was sent)
const DIR = () => path.resolve(process.env.BILL_DIR || path.join(path.dirname(process.env.DB_FILE && process.env.DB_FILE !== ':memory:' ? process.env.DB_FILE : path.join(__dirname, '..', 'data', 'x')), 'bills'));
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
// the file must really be what it says it is
function sigOk(mime, b) {
  const s = b.subarray(0, 12).toString('latin1');
  if (mime === 'image/jpeg') return s.startsWith('\xff\xd8\xff');
  if (mime === 'image/png') return s.startsWith('\x89PNG');
  if (mime === 'image/webp') return s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP';
  if (mime === 'application/pdf') return s.startsWith('%PDF-');
  return false;
}
const billOf = id => db.one('SELECT * FROM vendor_bills WHERE id = ?', Number(id)) || fail(404, 'Vendor bill not found.');
const fileOut = f => ({ id: f.id, mime: f.mime, pdf: f.mime === 'application/pdf', size: f.size, at: f.at, who: f.who, url: `/api/bill-files/${f.id}` });
// who adds: the owner, the manager, the accountant and the supervisor on any vendor bill; the cashier on the bills she uploaded
function canAdd(me, b) {
  if (!VIEW.includes(me.role) || b.status === 'CANCELLED' || b.kind === 'counter') return false;
  return me.role !== 'cashier' || b.by === me.name;
}
const count = billId => db.one('SELECT count(*) n FROM bill_files WHERE bill = ?', billId).n;
function list(me, billId) {
  const b = billOf(billId);
  return { bill: b.id, files: db.all('SELECT * FROM bill_files WHERE bill = ? ORDER BY id', b.id).map(fileOut), canAdd: canAdd(me, b), max: MAX };
}
function add(me, billId, data) {
  const b = billOf(billId);
  if (b.status === 'CANCELLED') fail(400, 'This bill is cancelled.');
  if (b.kind === 'counter') fail(400, 'A counter add has no vendor bill.');
  if (!canAdd(me, b)) fail(403, 'You can add photos only to the bills you uploaded.');
  const m = String(data || '').match(/^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) fail(400, 'Send a JPG, PNG or WEBP photo, or a PDF.');
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100) fail(400, 'This file is empty.');
  if (buf.length > MAX_BYTES) fail(400, 'This file is bigger than 8 MB.');
  if (!sigOk(m[1], buf)) fail(400, 'This file is not the photo or PDF it says it is.');
  if (count(b.id) >= MAX) fail(400, `A bill keeps at most ${MAX} pages. Remove one first.`);
  const dir = DIR();
  fs.mkdirSync(dir, { recursive: true });
  const file = `b${b.id}-${Date.now()}${crypto.randomBytes(3).toString('hex')}.${EXT[m[1]]}`;
  fs.writeFileSync(path.join(dir, file), buf);   // exactly as picked, full quality
  try {
    db.tx(() => {
      if (count(b.id) >= MAX) fail(400, `A bill keeps at most ${MAX} pages. Remove one first.`);
      db.run('INSERT INTO bill_files (bill, file, mime, size, at, who) VALUES (?,?,?,?,?,?)', b.id, file, m[1], buf.length, stamp(), me.name);
      audit(me, 'bill photo added', `${b.no} ${file}`);
    });
  } catch (e) { try { fs.unlinkSync(path.join(dir, file)); } catch (x) { /* already gone */ } throw e; }
  return { msg: 'Bill photo added.', n: count(b.id) };
}
// the file itself (read by GET /api/bill-files/:id for the roles that see bill photos)
function fileOf(fid) {
  const f = db.one('SELECT * FROM bill_files WHERE id = ?', Number(fid)) || fail(404, 'This bill photo is not here.');
  if (!/^[A-Za-z0-9._-]+$/.test(f.file)) fail(404, 'This bill photo is not here.');
  const p = path.join(DIR(), f.file);
  let st = null; try { st = fs.statSync(p); } catch (e) { /* not there */ }
  if (!st || !st.isFile()) fail(404, 'This bill photo file is not on the server.');
  return { path: p, mime: f.mime, name: f.file, size: st.size };
}
// the file out to the browser, sent here and not by Express's sendFile (it refuses a path that is not a full one, and Express 5
// also any folder whose name starts with a dot; the bills folder comes from .env)
function pipeOut(res, f) {
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Length', String(f.size));
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.setHeader('Content-Disposition', `inline; filename="${f.name}"`);
  const s = fs.createReadStream(f.path);
  s.on('error', () => {
    if (res.headersSent) return res.destroy();
    res.removeHeader('Content-Length'); res.removeHeader('Content-Disposition'); res.removeHeader('Content-Type');   // the error as words, not as a picture
    res.status(404).json({ error: 'This bill photo file could not be read on the server.' });
  });
  res.on('close', () => s.destroy());
  s.pipe(res);
}
// a wrong page out again: the owner or the manager, or the person who added it
function del(me, billId, fid) {
  const f = db.one('SELECT * FROM bill_files WHERE id = ? AND bill = ?', Number(fid), Number(billId)) || fail(404, 'This bill photo is not here.');
  if (!['owner', 'manager'].includes(me.role) && f.who !== me.name) fail(403, 'Only the owner, the manager or the person who added it can remove this page.');
  db.tx(() => { db.run('DELETE FROM bill_files WHERE id = ?', f.id); audit(me, 'bill photo removed', f.file); });
  if (/^[A-Za-z0-9._-]+$/.test(f.file)) { try { fs.unlinkSync(path.join(DIR(), f.file)); } catch (e) { /* already gone */ } }
  return { msg: 'Page removed.' };
}
// how many pages each bill has (lists)
function counts(ids) {
  const list = [...new Set((ids || []).map(Number).filter(n => n > 0))];
  if (!list.length) return new Map();
  return new Map(db.all(`SELECT bill, count(*) n FROM bill_files WHERE bill IN (${list.map(() => '?').join(',')}) GROUP BY bill`, ...list).map(r => [r.bill, r.n]));
}

module.exports = { VIEW, MAX, DIR, list, add, fileOf, pipeOut, del, counts, canAdd };
