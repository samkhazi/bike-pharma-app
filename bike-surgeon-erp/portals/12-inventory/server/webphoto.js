'use strict';
// Sam 14 Dec 2026 2:04 PM IST: "a photo for every part, fetch it from anywhere, fast; no time to take photos".
// Each active part with no photo (Bike Surgeon and The Moto Lab) is searched once on Brave Search's image API
// ("<brand> <part no.> <name> bike part"); the first picture that downloads is kept as the part's photo, marked as an
// internet photo (photos.web = 1) until a staff member presses Right (web = 2) or Wrong (the next picture of the same search
// comes, no new search). Rows with the same part number share one search. Nothing else of the part changes.
//
//   node --env-file=.env server/webphoto.js run      search every part without a photo (resumes where it stopped)
//   node --env-file=.env server/webphoto.js status   how far it is (one line)
//
// .env: BRAVE_KEY (optional, paid Brave Search API; without it Bing Images is read for free), WEBPHOTO_MAX (most searches in
// one run, default 20000), WEBPHOTO_RATE (searches a second, default 3).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const db = require('./db');

const API = 'https://api.search.brave.com/res/v1/images/search';
const MIME = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const FULL_MAX = 700 * 1024;          // a bigger picture: its search thumbnail is kept instead (disk stays small)
const HARD_MAX = 8 * 1024 * 1024;
const MIN_FREE = 2 * 1024 * 1024 * 1024;   // stop when the disk has less than 2 GB free
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

// Sam 14 Dec 2:24 PM IST (Saddam's way): 3 photos of every part saved as files named by the part number, plus a list
// (Brand, Part Number, Part Name, Photo 1-3) = <database folder>/part-photos/<BRAND>/<part no>_1.jpg and photos-list.csv
const EXPORT_N = 3;
const exportDir = () => path.join(path.dirname(process.env.DB_FILE && process.env.DB_FILE !== ':memory:' ? process.env.DB_FILE : path.join(__dirname, '..', 'data', 'x')), 'part-photos');
const safe = v => String(v || '').trim().replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'X';
const photoDir = () => process.env.PHOTO_DIR || path.join(path.dirname(process.env.DB_FILE && process.env.DB_FILE !== ':memory:' ? process.env.DB_FILE : path.join(__dirname, '..', 'data', 'x')), 'photos');
const stamp = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

function ensure() {
  db.run(`CREATE TABLE IF NOT EXISTS web_photo (
    pkey  TEXT PRIMARY KEY,               -- the part number key (rows with the same number share one search)
    q     TEXT NOT NULL,
    cands TEXT NOT NULL DEFAULT '[]',     -- [{img, thumb, page}] of the search, best first
    state TEXT NOT NULL DEFAULT '',       -- got | none (nothing found) | err
    err   TEXT NOT NULL DEFAULT '',
    at    TEXT NOT NULL DEFAULT ''
  )`);
  if (!db.all('PRAGMA table_info(web_photo)').some(c => c.name === 'files')) db.run("ALTER TABLE web_photo ADD COLUMN files TEXT NOT NULL DEFAULT '[]'");
  db.run(`CREATE TABLE IF NOT EXISTS web_photo_try (part INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (part, n))`);   // pictures already shown for a part
}

// The words of the search: brand, part number, a clean name, "bike part"
function queryOf(p) {
  const name = String(p.name || '').replace(/[#*_"|]+/g, ' ').replace(/\b(rs\.?|mrp)\s*[\d.,]+/ig, ' ').replace(/\s+/g, ' ').trim();
  const brand = String(p.brand || '').trim();
  const words = [brand, String(p.pno || '').trim(), name.toLowerCase().includes(brand.toLowerCase()) ? name.replace(new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').trim() : name, 'bike part'];
  return words.filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 140);
}

// Sam 14 Dec 3:13 PM IST: "free, no cost": with no BRAVE_KEY the search is Bing Images' own page, read like a browser does,
// slowly (WEBPHOTO_RATE default 0.4 a second). Each result is an <a class="iusc" m="{murl, turl, purl}">.
const unesc = t => t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function bingParse(html) {
  const out = [];
  for (const m of html.matchAll(/\sm="([^"]*murl[^"]*)"/g)) {
    try { const j = JSON.parse(unesc(m[1])); if (j.murl || j.turl) out.push({ img: j.murl || '', thumb: j.turl || '', page: j.purl || '' }); } catch { /* next */ }
  }
  if (!out.length) for (const m of unesc(html).matchAll(/"murl":"(https?:[^"]+)"[^}]*?"turl":"(https?:[^"]+)"/g)) out.push({ img: m[1], thumb: m[2], page: '' });
  return out.slice(0, 8);
}
async function bing(q) {
  const u = `https://www.bing.com/images/search?${new URLSearchParams({ q, form: 'HDRSC2', first: '1', adlt: 'strict', cc: 'IN', setlang: 'en' })}`;
  for (let i = 0; ; i++) {
    let r, html = '';
    try {
      r = await fetch(u, { headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-IN,en;q=0.9' }, signal: AbortSignal.timeout(25000) });
      html = await r.text();
    } catch (e) { r = { status: 0 }; }
    const found = bingParse(html);
    if (found.length) return found;
    const blocked = !r.status || r.status === 429 || r.status >= 500 || /captcha|challenge|unusual traffic/i.test(html);
    if (!blocked) return [];   // the page answered with no picture: nothing found for this part
    if (i >= 3) { const e = new Error(`Bing stopped answering (${r.status || 'no answer'}). Run the line again later: it goes on where it stopped.`); e.status = 'blocked'; throw e; }
    await sleep(60000 * (i + 1) * 2);   // wait 2, 4, 6 minutes and try again
  }
}

async function search(q, key) {
  if (!key) return bing(q);
  const u = `${API}?${new URLSearchParams({ q, count: '8', safesearch: 'strict', country: 'IN', spellcheck: '0' })}`;
  for (let i = 0; ; i++) {
    const r = await fetch(u, { headers: { Accept: 'application/json', 'X-Subscription-Token': key }, signal: AbortSignal.timeout(20000) });
    if (r.status === 429 && i < 5) { await sleep(2000 * (i + 1)); continue; }
    if (!r.ok) { const e = new Error(`Brave answered ${r.status}: ${(await r.text()).slice(0, 160)}`); e.status = r.status; throw e; }
    const j = await r.json();
    return (j.results || []).map(x => ({ img: (x.properties || {}).url || '', thumb: (x.thumbnail || {}).src || '', page: x.url || '' }))
      .filter(x => x.img || x.thumb).slice(0, 8);
  }
}

// One picture: JPG, PNG or WEBP by its first bytes, at least 2 KB. null = not usable.
async function download(url, max) {
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/webp,image/jpeg,image/png,image/*;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const len = Number(r.headers.get('content-length') || 0);
    if (len > max) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 2048 || buf.length > max) return null;
    const sig = buf.subarray(0, 12).toString('latin1');
    const ext = sig.startsWith('\xff\xd8') ? 'jpg' : sig.startsWith('\x89PNG') ? 'png' : sig.startsWith('RIFF') && sig.slice(8) === 'WEBP' ? 'webp' : '';
    return ext ? { buf, ext } : null;
  } catch { return null; }
}
// The candidate's own picture when it is small enough, else Brave's thumbnail of it
async function fetchCand(c) {
  return (c.img && await download(c.img, FULL_MAX)) || (c.thumb && await download(c.thumb, HARD_MAX)) || null;
}

function savePhoto(partId, pic) {
  const dir = photoDir();
  fs.mkdirSync(dir, { recursive: true });
  const file = `w${partId}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.${pic.ext}`;
  fs.writeFileSync(path.join(dir, file), pic.buf);
  db.tx(() => {
    db.run("INSERT INTO photos (part, file, at, who, web) VALUES (?,?,?,'Internet photo',1)", partId, file, stamp());
    db.run('UPDATE parts SET upd = ? WHERE id = ?', Date.now(), partId);
  });
  return file;
}

// The next picture of the part's search that it has not shown yet. true = a photo was put on the part.
async function nextFor(partId) {
  ensure();
  const p = db.one('SELECT id, pkey FROM parts WHERE id = ?', Number(partId));
  if (!p) return false;
  const w = db.one('SELECT * FROM web_photo WHERE pkey = ?', p.pkey);
  if (!w) return false;
  const cands = JSON.parse(w.cands || '[]');
  for (let n = 0; n < cands.length; n++) {
    if (db.one('SELECT 1 FROM web_photo_try WHERE part = ? AND n = ?', p.id, n)) continue;
    db.run('INSERT OR IGNORE INTO web_photo_try (part, n) VALUES (?,?)', p.id, n);
    const pic = await fetchCand(cands[n]);
    if (pic) { savePhoto(p.id, pic); return true; }
  }
  return false;
}

function status() {
  ensure();
  const todo = db.one(`SELECT count(DISTINCT p.pkey) n FROM parts p WHERE p.active = 1 AND p.store IN ('BS','ML')
    AND NOT EXISTS (SELECT 1 FROM photos x WHERE x.part = p.id) AND NOT EXISTS (SELECT 1 FROM web_photo w WHERE w.pkey = p.pkey)`).n;
  const s = db.one("SELECT count(*) n, sum(state = 'got') got, sum(state = 'none') none, sum(state = 'err') err FROM web_photo");
  const ph = db.one('SELECT sum(web = 1) chk, sum(web = 2) ok FROM photos');
  const st = JSON.parse(db.setting('webphoto_run', '{}'));
  return { searched: s.n || 0, got: s.got || 0, none: s.none || 0, err: s.err || 0, left: todo, toCheck: ph.chk || 0, right: ph.ok || 0, run: st };
}

async function run() {
  ensure();
  const key = String(process.env.BRAVE_KEY || '').trim();
  const setRun = o => db.setSetting('webphoto_run', JSON.stringify({ ...JSON.parse(db.setting('webphoto_run', '{}')), ...o, at: stamp() }));
  const max = Number(process.env.WEBPHOTO_MAX) || 20000, gap = 1000 / Math.max(0.05, Math.min(20, Number(process.env.WEBPHOTO_RATE) || (key ? 3 : 0.4)));
  setRun({ on: 1, pid: process.pid, why: '' });
  // parts in stock first, then the rest; one search per part number
  const rows = db.all(`SELECT p.pkey, min(p.id) id, max(p.stock > 0) instock FROM parts p WHERE p.active = 1 AND p.store IN ('BS','ML') AND p.pkey != ''
    AND NOT EXISTS (SELECT 1 FROM photos x WHERE x.part = p.id) AND NOT EXISTS (SELECT 1 FROM web_photo w WHERE w.pkey = p.pkey)
    GROUP BY p.pkey ORDER BY instock DESC, min(p.id)`);
  console.log(`${stamp()}: ${rows.length} part numbers to search`);
  let done = 0, stop = '', last = 0, empties = [], pause = false, pauses = 0;
  const one = async r => {
    const p = db.one('SELECT * FROM parts WHERE id = ?', r.id);
    const q = queryOf(p);
    let cands = [], state = 'none', err = '';
    try { cands = await search(q, key); } catch (e) {
      if (e.status === 'blocked' && pauses < 24) { pause = true; return; }   // Bing refuses for a while: wait, then the same part again
      if ([401, 402, 403, 'blocked'].includes(e.status)) { stop = e.message; return; }   // key wrong, or the plan's money/limit is over
      state = 'err'; err = e.message.slice(0, 200);
    }
    db.run('INSERT OR REPLACE INTO web_photo (pkey, q, cands, state, err, at) VALUES (?,?,?,?,?,?)', r.pkey, q, JSON.stringify(cands), cands.length ? 'got' : state, err, stamp());
    // many empty answers in a row = the search is quietly refusing, not "nothing found": stop, and search those again next time
    if (!cands.length) { empties.push(r.pkey); if (!key && empties.length >= 15) { for (const k of empties) db.run('DELETE FROM web_photo WHERE pkey = ?', k); empties = []; if (pauses < 24) pause = true; else stop = 'Bing gave no pictures 15 times in a row (it may be refusing for a while). Run the line again in an hour: it goes on where it stopped.'; } return; }
    empties = [];
    // up to 3 pictures, saved by part number for the list; the first one also goes on each row of this number in Inventory
    const pics = [];
    for (let n = 0; n < cands.length && pics.length < EXPORT_N; n++) { const pic = await fetchCand(cands[n]); if (pic) pics.push({ n, pic }); }
    if (!pics.length) { db.run("UPDATE web_photo SET state = 'none' WHERE pkey = ?", r.pkey); return; }
    const dir = path.join(exportDir(), safe(p.brand || 'NO-BRAND'));
    fs.mkdirSync(dir, { recursive: true });
    const files = pics.map((x, i) => { const f = `${safe(p.pno)}_${i + 1}.${x.pic.ext}`; fs.writeFileSync(path.join(dir, f), x.pic.buf); return `${safe(p.brand || 'NO-BRAND')}/${f}`; });
    db.run('UPDATE web_photo SET files = ? WHERE pkey = ?', JSON.stringify(files), r.pkey);
    for (const part of db.all('SELECT p.id FROM parts p WHERE p.pkey = ? AND p.active = 1 AND NOT EXISTS (SELECT 1 FROM photos x WHERE x.part = p.id)', r.pkey)) {
      for (let n = 0; n <= pics[0].n; n++) db.run('INSERT OR IGNORE INTO web_photo_try (part, n) VALUES (?,?)', part.id, n);
      savePhoto(part.id, pics[0].pic);
    }
  };
  const busy = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (pause) {   // Bing refused: 30 minutes, then go on from the parts not searched yet
      await Promise.all(busy); pause = false; pauses++;
      setRun({ on: 1, why: `Bing refused for a while: waiting 30 minutes (pause ${pauses})` });
      console.log(`${stamp()}: Bing refused, waiting 30 minutes (pause ${pauses})`);
      await sleep(30 * 60000);
      setRun({ on: 1, why: '' });
      i = Math.max(-1, i - 8); continue;   // the last few may have been refused: their rows are not saved, so look again
    }
    if (db.one('SELECT 1 FROM web_photo WHERE pkey = ?', r.pkey)) continue;
    if (stop || done >= max) break;
    if (done % 200 === 0) {
      try { const f = fs.statfsSync(photoDir()); if (f.bavail * f.bsize < MIN_FREE) { stop = 'the disk has less than 2 GB free'; break; } } catch {}
    }
    const wait = last + gap * (key ? 1 : 0.7 + Math.random() * 0.6) - Date.now(); if (wait > 0) await sleep(wait);
    last = Date.now(); done++;
    const t = one(r).catch(e => console.log('part', r.pkey, e.message)).finally(() => busy.delete(t));
    busy.add(t);
    while (busy.size >= (key ? 6 : 2)) await Promise.race(busy);
    if (done % 100 === 0) { const s = status(); setRun({ on: 1, ...s, run: undefined }); console.log(`${stamp()}: ${done} searched, ${s.toCheck} photos to check, ${s.left} left`); }
  }
  await Promise.all(busy);
  exportList();
  const s = status();
  setRun({ on: 0, why: stop, done });
  console.log(`${stamp()}: ${stop ? 'STOPPED: ' + stop : 'done'}. ${s.searched} searched, ${s.got} with a photo, ${s.none} nothing found, ${s.left} left, ${s.toCheck} to check`);
}

// photos-list.csv (opens in Excel): every part number searched, its brand, name and the 3 photo files
function exportList() {
  ensure();
  const q = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const rows = db.all(`SELECT w.files, w.state, p.brand, p.pno, p.name FROM web_photo w JOIN parts p ON p.id = (SELECT min(id) FROM parts x WHERE x.pkey = w.pkey)
    ORDER BY p.brand, p.pno`);
  const lines = ['Brand,Part Number,Part Name,Photo 1,Photo 2,Photo 3,Found'];
  for (const r of rows) { const f = JSON.parse(r.files || '[]'); lines.push([r.brand, r.pno, r.name, f[0], f[1], f[2], f.length ? 'yes' : 'no'].map(q).join(',')); }
  fs.mkdirSync(exportDir(), { recursive: true });
  fs.writeFileSync(path.join(exportDir(), 'photos-list.csv'), '\ufeff' + lines.join('\r\n') + '\r\n');
  return { rows: rows.length, dir: exportDir() };
}

module.exports = { nextFor, status, queryOf, ensure, run, exportList, exportDir };

if (require.main === module) {
  process.env.TZ ||= 'Asia/Kolkata';
  db.open();
  const cmd = process.argv[2];
  if (cmd === 'run') run().catch(e => { console.log('FAILED', e.message); process.exit(1); });
  else if (cmd === 'status') { const s = status(); console.log(JSON.stringify(s)); }
  else if (cmd === 'export') { const x = exportList(); console.log(JSON.stringify(x)); }
  else console.log('use: run | status | export');
}
