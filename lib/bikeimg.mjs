// 27f (Sam 2026-12-05 "site se hi utha"): the customer's own bike photo, found once on the maker's website by brand + model + colour
// (the RC's colour name first), saved in data/photos/bikes and shown on every customer card with that bike. Sam was told the maker's
// terms limit the photos to personal use and chose to use them. One page and one photo per new bike + colour; nothing is hotlinked.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import os from 'node:os';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
async function get(url, ms = 25000, max = 12e6, hd = {}) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': UA, Accept: '*/*', ...hd }, redirect: 'follow' });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer()); return b.length > max ? null : b;
  } catch { return null; } finally { clearTimeout(t); }
}
const kindOf = b => b && b.length > 12 ? (b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.slice(0, 4).toString('latin1') === '\x89PNG' ? 'png' : b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? 'webp' : '') : '';

// ---------- Royal Enfield: www.royalenfield.com/in/en/motorcycles/<model>/ lists every colour (/colors/<colour>/...) ----------
const RE = 'https://www.royalenfield.com';
let reList = null;
async function reModels() {
  if (reList && Date.now() - reList.t < 864e5) return reList.l;
  const b = await get(RE + '/in/en/motorcycles/'); if (!b) return reList ? reList.l : [];
  const l = [...new Set([...b.toString('utf8').matchAll(/\/in\/en\/motorcycles\/([a-z0-9-]+)\//g)].map(m => m[1]))].filter(s => !/booking|compare|test-ride|accessor/.test(s));
  reList = { t: Date.now(), l }; return l;
}
function best(list, want, key = x => x, alpha = false) {   // the entry sharing most words with `want` (numbers count double); null when none shares a word (alpha: a word with letters)
  let top = null, sc = 0;
  for (const x of list) { const w = new Set(words(key(x))); let s = 0, a = 0; for (const t of want) if (w.has(t)) { s += /\d/.test(t) ? 2 : 1; if (/[a-z]/.test(t)) a = 1; } if (alpha && !a) continue; s -= (w.size - want.filter(t => w.has(t)).length) * 0.01; if (s > sc) { sc = s; top = x; } }
  return top;
}
const SKIP = new Set(['new', 'studio', 'images', 'image', 'revamp', 'rena', 'shots', 'product', '360']);
const colName = d => { const p = d.split('/'); for (let i = p.length - 1; i > 0; i--) if (!SKIP.has(p[i]) && !/^\d+$/.test(p[i]) && !/^(colou?rs?|product-shots|studio-shots|360-(images|view)|new-studio-shots)$/.test(p[i])) return p[i]; return p.pop(); };
async function reFind(model, colour) {
  let mw = words(model).filter(w => !['royal', 'enfield', 're', 'new', 'bs6', 'bs4'].includes(w));
  if (mw.includes('himalayan') && (mw.includes('450') || mw.includes('452'))) mw = ['new', 'himalayan'];
  const all = await reModels(), slug = best(all, mw, x => x, true); if (!slug) return { none: 'model not on the website' };
  const sw = words(slug).filter(w => !/^\d+$/.test(w) && w !== 'new'), others = all.filter(o => o !== slug && sw.every(w => words(o).includes(w)) && words(o).length > words(slug).length);
  const pg = await get(RE + '/in/en/motorcycles/' + slug + '/'); if (!pg) return { none: 'website did not answer' };
  const urls = [...new Set([...pg.toString('utf8').matchAll(/\/content\/dam\/[^"'\s()]+?\.(?:webp|png|jpe?g)/gi)].map(m => m[0]))]
    .filter(u => /\/(colou?rs?|product-shots|studio-shots|360-(?:images|view))\//i.test(u) && !/tanks?(-shots?)?\/|tank-shot|icon|logo|banner|thumb|lifestyle|accessor|gallery/i.test(u) && !u.includes('#'))
    .filter(u => sw.every(w => u.toLowerCase().includes(w)) && !others.some(o => u.toLowerCase().includes(o.replace(/-\d+$/, ''))));
  const sets = new Map(); for (const u of urls) { const d = u.slice(0, u.lastIndexOf('/')), c = colName(d); if (!sets.has(c)) sets.set(c, []); sets.get(c).push(u); }
  if (!sets.size) return { none: 'no colour photos on the model page', slug };
  const cw = words(colour), hit = best([...sets.keys()], cw), col = hit || [...sets.keys()][0], files = sets.get(col);
  for (const u of files) { const m = u.match(/^(.*?)(\d+)\.(webp|png|jpe?g)$/i); if (!m || +m[2] > 1) continue;   // 27s: a 360 set: the frame from the front left
    const r = await pick360(RE + m[1], +m[2], m[2].length, m[3]).catch(() => null); if (r) return { ...r, slug, colour: col, exact: !!hit, q3: true }; break; }
  const frame = files.find(u => /-0\d\d\.(webp|png|jpe?g)$/i.test(u));
  const tries = frame ? ['021', '022', '000'].map(n => frame.replace(/-0\d\d\.(\w+)$/, '-' + n + '.$1')) : [files.find(u => /1\.(png|webp|jpe?g)$/i.test(u)) || files[0]];
  for (const u of tries) { const b = await get(RE + u); if (kindOf(b)) return { b, src: RE + u, slug, colour: col, exact: !!hit }; }
  return { none: 'photo did not download', slug };
}


// ---------- Honda: www.honda2wheelersindia.com/motorcycle/<model> and /scooter/<model> list every colour (.../<model>/Colours/<Colour_Name>.png) ----------
const HO = 'https://www.honda2wheelersindia.com';
let hoList = null;
async function hoModels() {
  if (hoList && Date.now() - hoList.t < 864e5) return hoList.l;
  const l = new Set();
  for (const k of ['motorcycle', 'scooter']) { const b = await get(HO + '/' + k); if (b) for (const m of b.toString('utf8').matchAll(/href="\/(motorcycle|scooter)\/([A-Za-z0-9-]+)"/g)) l.add(m[1] + '/' + m[2]); }
  if (l.size) hoList = { t: Date.now(), l: [...l] }; return hoList ? hoList.l : [];
}
async function hoFind(model, colour) {
  // the model's words and joined pairs (SP125, Activa 125, CB350) against the page names split and joined the same way
  const tok = (x, split) => { const w = words(String(x).replace(/'/g, '')), o = new Set(w); for (let i = 0; i + 1 < w.length; i++) o.add(w[i] + w[i + 1]); if (split) for (const t of w) for (const p of t.split(/(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/)) o.add(p); return o; };
  const mt = [...tok(model)].filter(w => !['honda', 'new', 'bs6', 'bs4'].includes(w));
  let slug = null, sc = 0;
  for (const x of (await hoModels()).filter(x => !/limited|special|anniversary|x-edition|bigwing|2026/i.test(x))) {
    const st = tok(x.split('/')[1], true); let s = 0, a = 0;
    for (const w of mt) if (st.has(w)) { s += /\d/.test(w) ? 2 : 1; if (/[a-z]/.test(w) && w !== 'cb') a = 1; }
    if (!a) continue; s -= st.size * 0.01; if (s > sc) { sc = s; slug = x; } }
  if (!slug) return { none: 'model not on the website' };
  const pg = await get(HO + '/' + slug); if (!pg) return { none: 'website did not answer' };
  const t = pg.toString('utf8').replace(/\\u002F/g, '/').replace(/\\\//g, '/').replace(/%2F/gi, '/').replace(/%3A/gi, ':');
  // every photo whose file or folder is named after a colour (Colours/Pearl_Siren_Blue.png, 360/3/Pearl_Igneous_Black.png, CB350/.../Mat-Axis-Gray-Metallic-Pro/01.png)
  const COL = /metallic|pearl|matt?e?[-_ ]|black|red|white|gr[ae]y|blue|green|orange|yellow|brown|silver|bronze|maroon|beige/i;
  const sets = new Map(), own = slug.split('/')[1].toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
  for (const m of t.matchAll(/https:\/\/edge\.sitecorecloud\.io\/[^"'\s\\)]+?\.(?:png|webp|jpe?g)/gi)) {
    const u = m[0]; if (!u.toLowerCase().replace(/[^a-z0-9]/g, '').includes(own)) continue; if (/\/(nav|menu|plp|plp-images|meta|productemicalculator|style|safety|technology|comfort|convenience|design|banner|specification|accessories|360-colors-background)\//i.test(u) || /seat-cover|icon|logo|-bg\.|bg1920/i.test(u)) continue;
    const p = u.split('/'), f = p.pop().replace(/\.\w+$/, ''), d = p.pop(), name = /^\d+$/.test(f) ? d : f;
    if (!COL.test(name)) continue;
    const fr = /^\d+$/.test(f) ? +f : 0, o = sets.get(name); if (!o || fr < o.fr) sets.set(name, { u, fr });
  }
  if (process.env.BIKEIMG_DEBUG) console.log([...sets.keys()].join(' '));
  if (!sets.size) {   // colour photos named by number only (Color1.png), else the 360 view's first frame: one colour, the customer's may differ
    const f = [...t.matchAll(/https:\/\/edge\.sitecorecloud\.io\/[^"'\s\\)]+?\/colou?rs?\/[^"'\s\\)\/]+?\.(?:png|webp)/gi)].map(m => m[0]).filter(x => x.toLowerCase().replace(/[^a-z0-9]/g, '').includes(own)).sort()[0] || [...t.matchAll(/https:\/\/edge\.sitecorecloud\.io\/[^"'\s\\)]+?\/360\/0?1\.(?:png|webp)/gi)].map(m => m[0]).filter(x => !/nav\//i.test(x))[0];
    const b = f && await get(f); if (kindOf(b)) return { b, src: f, slug, colour: '360' };
    return { none: 'no colour photos on the model page', slug }; }
  const hit = best([...sets.keys()], words(colour), x => x.replace(/[_-]/g, ' ')), nm = hit || [...sets.keys()][0], u = sets.get(nm).u;
  const b = await get(u); if (kindOf(b)) return { b, src: u, slug, colour: u.split('/').pop(), exact: !!hit };
  return { none: 'photo did not download', slug };
}


// ---------- every brand: www.bikewale.com/<brand>-bikes/<model>/colours/ names each colour with its side photo, old models too ----------
const BW = 'https://www.bikewale.com', BWB = { 'Royal Enfield': 'royalenfield', Honda: 'honda', Hero: 'hero', Bajaj: 'bajaj', TVS: 'tvs', Yamaha: 'yamaha', Suzuki: 'suzuki', KTM: 'ktm' };
const bwList = {}, LF = 'Left Front Three Quarter', RF = 'Right Front Three Quarter', ANGLES = [LF];
const CSTOP = new Set(['with', 'and', 'metallic', 'met', 'pearl', 'matt', 'matte', 'mat', 'gloss', 'glossy', 'dual', 'tone', 'single', 'seat', 'new', 'colour', 'color', 'p', 'm', 's']);
const BASE = { black: '111111', white: 'f2f2f2', grey: '808080', gray: '808080', silver: 'c0c0c0', red: 'c01818', blue: '1f4fa0', green: '2e7d32', yellow: 'f2c200', orange: 'f07020', brown: '6b4226', maroon: '6d0f1a', gold: 'c9a227', golden: 'c9a227', purple: '6a1b9a', cyan: '00a0c0', beige: 'd8c8a0', copper: 'b87333', bronze: 'a0703a' };
const rgb = h => { h = String(h || '').split(',')[0].replace(/[^0-9a-f]/gi, ''); return h.length === 6 ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) : null; };
function nearHex(cols, cw) {   // no colour name in common: the photo whose paint is closest to the RC's plain colour word
  const w = cw.find(x => BASE[x]); if (!w) return null; const t = rgb(BASE[w]); let top = null, d0 = 1e9;
  for (const c of cols) { const v = rgb(c.hexCode); if (!v) continue; const d = v.reduce((a, x, i) => a + (x - t[i]) ** 2, 0); if (d < d0) { d0 = d; top = c; } }
  return top;
}
async function bwModels(br) {
  const o = bwList[br]; if (o && Date.now() - o.t < 864e5) return o.l;
  const b = await get(BW + '/' + br + '-bikes/'); if (!b) return o ? o.l : [];
  // each model page with its shown name (the address can differ: Pulsar NS200 is /pulsar-ns/)
  const t = b.toString('utf8').replace(/\\u0022/g, '"'), nm = new Map();
  for (const m of t.matchAll(/"modelName":"([^"]+)","modelMaskingName":"([a-z0-9-]+)"/g)) nm.set(m[2], m[1]);
  for (const m of t.matchAll(new RegExp('title="([^"]+)"[^>]*href="/' + br + '-bikes/([a-z0-9-]+)/"', 'g'))) if (!nm.has(m[2])) nm.set(m[2], m[1].replace(/&amp;/g, '&'));
  for (const m of t.matchAll(new RegExp('href="/' + br + '-bikes/([a-z0-9-]+)/"', 'g'))) if (!nm.has(m[1])) nm.set(m[1], m[1]);
  const l = [...nm].map(([s, n]) => ({ s, n }));
  if (l.length) bwList[br] = { t: Date.now(), l }; return l;
}
const bwTok = x => { const w = words(String(x).replace(/'/g, '')), o = new Set(w); for (let i = 0; i + 1 < w.length; i++) { o.add(w[i] + w[i + 1]); o.add(w[i + 1] + w[i]); } for (const t of w) for (const p of t.split(/(?<=[a-z])(?=\d)|(?<=\d)(?=[a-z])/)) o.add(p); return o; };
async function bwFind(brand, model, colour, year) {
  const br = BWB[brand]; if (!br) return { none: 'brand not on bikewale' };
  const drop = new Set([...words(brand), 're', 'new', 'bs6', 'bs4', 'bsvi', 'bsiv', 'obd2', 'obd2b']);
  const mt = [...bwTok(model)].filter(w => !drop.has(w)); if (!mt.length) return { none: 'no model name' };
  const y = +year || 0, ranked = [];
  for (const { s: x, n } of await bwModels(br)) {
    const yr = x.match(/-((?:19|20)\d\d)(?:-((?:19|20)\d\d))?$/) || x.match(/^((?:19|20)\d\d)(?:-((?:19|20)\d\d))?-/), base = yr ? (yr.index ? x.slice(0, yr.index) : x.slice(yr[0].length)) : x;
    const st = new Set([...bwTok(n.replace(/\s*\[?\(?\b(19|20)\d\d\b.*$/, '').replace(/^\s*\w+\s+(19|20)\d\d(-(19|20)\d\d)?\s+/, '')), ...bwTok(base)].filter(w => !drop.has(w))); let s = 0, a = 0;
    for (const w of mt) if (w.length > 1 && st.has(w)) { s += /\d/.test(w) ? 2 : 1; if (/[a-z]/.test(w) && !['cb', 'hf', 'tvs'].includes(w)) a = 1; }
    if (!a) continue; s -= [...st].filter(w => !mt.includes(w)).length * 0.01;
    const ym = !!(yr && y && y >= +yr[1] && y <= +(yr[2] || yr[1]));
    const cur = !!(yr && +(yr[2] || yr[1]) >= new Date().getFullYear() - 1);   // a page like classic-350-2024-2025 is today's bike, not an old one
    if (yr) s += ym ? 0.5 : -0.5;   // an old-generation page only when the bike's year falls in it
    if (s > 0) ranked.push([s, x, ym && !cur]); }
  if (!ranked.length) return { none: 'model not on bikewale' };
  ranked.sort((p, q) => q[0] - p[0]);
  let slug = '', cols = [];
  let gone = false;
  for (const [, x, ym] of ranked.slice(0, 3)) {   // the best page with photos: one for each colour, else (an old model) the gallery's photo of the bike
    const pg = await get(BW + '/' + br + '-bikes/' + x + '/colours/'), t = pg ? pg.toString('utf8').replace(/\\u0022/g, '"') : '', i = t.indexOf('"colors":['); cols = [];
    if (i >= 0) try { let d = 0, j = i + 9; for (; j < t.length; j++) { if (t[j] === '[') d++; else if (t[j] === ']' && !--d) break; } cols = JSON.parse(t.slice(i + 9, j + 1)); } catch { cols = []; }
    cols = cols.filter(c => c && c.name && /^https:\/\/imgd\.aeplcdn\.com\//.test(c.imagePath || ''));
    if (cols.length) { slug = x; gone = ym; break; }
    const gp = await get(BW + '/' + br + '-bikes/' + x + '/images/'), gm = gp && gp.toString('utf8').match(/<script id="initial-state" type="application\/json">([\s\S]*?)<\/script>/);
    let L = []; try { L = gm ? ((JSON.parse(gm[1]).imageDetails || {}).images || []).filter(i => i && /^https:\/\/imgd\.aeplcdn\.com\/.+\.(jpe?g|png|webp)(\?|$)/i.test(i.path || '') && !/no-bike-image/.test(i.path)) : []; } catch {}
    const g = L.find(i => i.tagName === LF) || (PY && L.find(i => i.tagName === RF)) || L.find(i => /side view|three quarter/i.test(i.tagName || '')) || L[0];
    if (g) {
      const u = g.path.replace(/^(https:\/\/imgd\.aeplcdn\.com\/)\d+x\d+\//, '$11280x720/');
      const b = await get(u, 25000, 12e6, { Referer: BW + '/', Accept: 'image/webp,image/png,image/jpeg,*/*;q=0.5', 'Sec-Fetch-Dest': 'image' });
      if (kindOf(b)) return { b, src: u, flip: g.tagName === RF, slug: 'bikewale/' + x + ' (old gallery)', colour: 'any', exact: false, q3: false, old: ym };
    }
    if (ym) { gone = true; break; } }   // the bike's own generation has no photo: a newer one would show a different bike
  if (!cols.length) return { none: gone ? 'old model: no photo on bikewale' : 'no photos on bikewale', slug: ranked[0][1], gone };
  const old = gone;
  // most colour words in common; a tie (Black Heavy Grey / Blue Black for a black bike) goes to the closest paint
  const cw = [...new Set(words(colour).filter(w => !CSTOP.has(w)))], cs = cols.map(c => { const n = new Set(words(c.name)); return cw.reduce((a, w) => a + (n.has(w) ? 1 : 0), 0); }), top = Math.max(0, ...cs);
  const tied = top ? cols.filter((c, i) => cs[i] === top) : [], hit = tied.length ? (tied.length > 1 && nearHex(tied, cw)) || tied[0] : null, c = hit || nearHex(cols, cw) || cols[0];
  // the app's look (like the mockups): front three-quarter from the left, headlight and number plate in view. A studio shot of it in the RC colour,
  // else the right-hand one mirrored, else the colour page's side photo in the RC colour
  const IMG = { Referer: BW + '/', Accept: 'image/webp,image/png,image/jpeg,*/*;q=0.5', 'Sec-Fetch-Dest': 'image' }, big = p => p.replace(/^(https:\/\/imgd\.aeplcdn\.com\/)\d+x\d+\//, '$11280x720/').replace(/\?.*$/, '?q=80');
  const gp = await get(BW + '/' + br + '-bikes/' + slug + '/images/'), gm = gp && gp.toString('utf8').match(/<script id="initial-state" type="application\/json">([\s\S]*?)<\/script>/);
  let L = []; try { L = gm ? ((JSON.parse(gm[1]).imageDetails || {}).images || []).filter(x => x && /^https:\/\/imgd\.aeplcdn\.com\//.test(x.path || '')) : []; } catch {}
  const pick = (tag, same) => L.filter(x => x.tagName === tag && (same ? x.colorId === c.id : x.colorId !== c.id));
  const cands = [...pick(LF, true).map(x => [x, 0, 1]), ...(PY ? pick(RF, true).map(x => [x, 1, 1]) : [])].slice(0, 4);   // Sam: never another colour
  for (const [x, flip, same] of cands) {
    const u = big(x.path), b = await get(u, 25000, 12e6, IMG); if (!kindOf(b) || !studio(b)) continue;   // a road or showroom photo: not for the card
    const other = same ? null : cols.find(k => k.id === x.colorId);
    return { b, src: u, flip: !!flip, slug: 'bikewale/' + slug + ' (' + x.tagName + (flip ? ', mirrored' : '') + ')', colour: same ? c.name : (other ? other.name : 'other colour') + ' (not ' + c.name + ')', exact: !!hit && !!same, q3: true, old };
  }
  const u = big(c.imagePath), b = await get(u, 25000, 12e6, IMG);
  if (kindOf(b)) return { b, src: u, slug: 'bikewale/' + slug + ' (colour page)', colour: c.name, exact: !!hit, q3: false, old };
  return { none: 'photo did not download', slug };
}
// ---------- Yamaha: www.yamaha-motor-india.com/yamaha-<model>.html shows each colour (front three-quarter from the right) with its VAHAN (RC) colour name ----------
const YA = 'https://www.yamaha-motor-india.com';
let yaList = null;
async function yaModels() {
  if (yaList && Date.now() - yaList.t < 864e5) return yaList.l;
  const l = new Set(); for (const pg of ['/', '/yamaha-bikes.html', '/yamaha-scooters.html']) { const b = await get(YA + pg); if (b) for (const m of b.toString('utf8').matchAll(/href="\/(yamaha-[a-z0-9-]+)\.html"/g)) if (!/announce|bluesquare|buyersguide|gettingstarted|comparison|productenquiry|terms|whatsnew|bikes$|scooters$|versions$/.test(m[1])) l.add(m[1]); }
  if (l.size) yaList = { t: Date.now(), l: [...l] }; return yaList ? yaList.l : [];
}
async function yaFind(model, colour) {   // a bare R15 finds r15v4 (today's R15)
  const mt = [...bwTok(model)].filter(w => !['yamaha', 'new', 'bs6', 'bs4', 'fi'].includes(w) && w.length > 1);
  let slug = null, sc = 0;
  for (const x of await yaModels()) { const sl = x.replace(/^yamaha-/, ''), st = new Set([...bwTok(sl), ...bwTok(sl.replace(/-/g, ''))]); let s = 0, a = 0; for (const w of mt) if (st.has(w)) { s += /\d/.test(w) ? 2 : 1; if (/[a-z]/.test(w)) a = 1; } else if (/[a-z]\d/.test(w) && [...st].some(t => t.startsWith(w))) { s += [...st].some(t => t.startsWith(w) && /^v\d/.test(t.slice(w.length))) ? 1.6 : 1.5; a = 1; } if (!a) continue; s -= st.size * 0.01; if (s > sc) { sc = s; slug = x; } }
  if (!slug) return { none: 'model not on the Yamaha website' };
  const pg = await get(YA + '/' + slug + '.html'); if (!pg) return { none: 'website did not answer', slug };
  const t = pg.toString('utf8'), cols = [];
  for (const m of t.matchAll(/id="([a-z0-9_-]+)_color_details"[^>]*>/g)) {   // the block's text up to the price (a <div> inside cut it short before)
    const seg = t.slice(m.index + m[0].length, m.index + 3000).split(/Ex-Showroom|_color_details"/)[0], txt = seg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), vahan = ((seg.match(/VAHAN Portal\s*:\s*([^<]+)/i) || [])[1] || '').trim(), name = txt.replace(/As per VAHAN.*$/i, '').trim() || m[1].replace(/[_-]+/g, ' ').toUpperCase();
    const im = t.match(new RegExp('bike_color_' + m[1].replace(/[-]/g, '\\-') + '[ "][^>]*>\\s*<img src="([^"]+)"'));
    if (im && !cols.some(c => c.img === im[1])) cols.push({ name, vahan, img: im[1] });
  }
  if (!cols.length) return { none: 'no colour photos on the model page', slug };
  const cw = words(colour), norm = x => words(x).join(' ').replace(/mettalic/g, 'metallic');
  const rc = norm(colour), vh = cols.filter(k => k.vahan && rc.includes(norm(k.vahan))), c = vh.find(k => cw.some(w => w.length > 2 && !CSTOP.has(w) && words(k.name).includes(w))) || vh.find(k => !/edition|monster|motogp|special/i.test(k.name)) || vh[0];   // two paints with one RC name: the plain one
  // not the RC colour on the site: the one of the same shade (a black bike: black, else grey or carbon), never a white one for a black bike
  const cw2 = cw.map(w => w.replace('mettalic', 'metallic')).filter(w => !CSTOP.has(w) && w.length > 1), near = { black: ['black', 'grey', 'gray', 'carbon', 'dark'], grey: ['grey', 'gray', 'silver', 'black'], gray: ['grey', 'gray', 'silver', 'black'], blue: ['blue'], red: ['red', 'maroon'], white: ['white', 'silver'], silver: ['silver', 'grey', 'white'] };
  const shade = !c && (best(cols, cw2, k => k.name, true) || cw2.reduce((f, w) => f || (near[w] || []).reduce((g, n) => g || cols.find(k => words(k.name).includes(n)), null), null));
  const pick = c || shade || cols[0], u = YA + pick.img.replace(/\?.*$/, ''), b = await get(u);
  if (kindOf(b)) return { b, src: u, slug: 'yamaha/' + slug, colour: pick.name + (pick.vahan ? ' (' + pick.vahan + ')' : ''), exact: !!c, q3: true, flip: true };
  return { none: 'photo did not download', slug };
}

const SITE = { 'Royal Enfield': reFind, Honda: hoFind, Yamaha: yaFind };
// Sam (5 Dec): the RC colour first, the mockup angle (front three-quarter from the left) when that colour has it
async function findAny(b, m, colour, year) {
  const bw = await bwFind(b, m, colour, year).catch(() => null);
  if (bw && (bw.gone || (bw.b && bw.old))) return bw;   // an old generation: the maker's site has only today's bike
  const own = SITE[b] ? await SITE[b](m, colour).catch(() => null) : null;
  const ok = (r, ex, q) => r && r.b && (!ex || r.exact) && (!q || r.q3);
  return [[own, 1, 1], [bw, 1, 1], [own, 1, 0], [bw, 1, 0], [bw, 0, 1], [own, 0, 0], [bw, 0, 0]].find(([r, ex, q]) => ok(r, ex, q))?.[0] || own || bw || { none: 'not found' };
}
export const bikeImgBrands = Object.keys(BWB);

// smaller for phones: cut the empty margin, at most 900 px wide, WebP (keeps a see-through background); the maker's file as it is when Pillow is missing
// a studio shot: the picture's edges are (nearly all) plain white or see-through
let PY = '';
const STUDIO = `import sys,io\nfrom PIL import Image\ni=Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGBA');W,H=i.size\npts=[(x,y) for x in range(0,W,max(1,W//40)) for y in (0,H-1)]+[(x,y) for y in range(0,H,max(1,H//40)) for x in (0,W-1)]\nok=sum(1 for p in pts if i.getpixel(p)[3]<20 or min(i.getpixel(p)[:3])>=232)\nok=max(ok,sum(1 for p in pts if max(i.getpixel(p)[:3])<=28))\nprint('Y' if ok>=0.9*len(pts) else 'N')`;
const NOFLOOR = `from PIL import Image,ImageChops,ImageDraw
def nofloor(i):
  # a flat dark studio floor (an ellipse in one or two flat greys) under a cut-out bike (RE Hunter): fill it from its outer edge and take it out
  if i.getchannel('A').getextrema()[0]>=250: return i
  W,H=i.size;g=Image.new('RGB',(W,H),(255,255,255));g.paste(i.convert('RGB'),mask=i.getchannel('A').point(lambda v:255 if v>0 else 0));px=g.load();ia=i.load();seeds=[]
  flat=lambda q:max(q)<=48 and max(q)-min(q)<=3
  for y in range(int(H*0.55),H,max(1,H//80)):
    for xs in (range(W),range(W-1,-1,-1)):
      last=None
      for x in xs:
        if ia[x,y][3]==0: continue
        q=px[x,y]
        if not flat(q): break
        if q!=last: seeds.append((x,y));last=q
  if len(seeds)<6: return i
  M=(1,254,3)
  for s in seeds:
    if px[s]!=M: ImageDraw.floodfill(g,s,M,thresh=4)
  R,G,B=g.split();k=ImageChops.multiply(ImageChops.multiply(R.point(lambda v:255 if v==1 else 0),G.point(lambda v:255 if v==254 else 0)),B.point(lambda v:255 if v==3 else 0))
  b=k.getbbox()
  if not b or b[2]-b[0]<W*0.3: return i
  from PIL import ImageFilter
  L=i.convert('RGB');r,gg,bb=L.split();mx=ImageChops.lighter(ImageChops.lighter(r,gg),bb);mn=ImageChops.darker(ImageChops.darker(r,gg),bb)
  fd=ImageChops.multiply(mx.point(lambda v:255 if v<=48 else 0),ImageChops.subtract(mx,mn).point(lambda v:255 if v<=4 else 0))
  ed=ImageChops.lighter(fd,i.getchannel('A').point(lambda v:255 if v<250 else 0))
  for _ in range(2): k=ImageChops.lighter(k,ImageChops.multiply(k.filter(ImageFilter.MaxFilter(3)),ed))
  a=ImageChops.subtract(i.getchannel('A'),k);i=i.copy();i.putalpha(a);return i
`;
const FEAT = NOFLOOR + `import sys,json\nfrom PIL import Image\nout=[]\nfor f in sys.argv[1:]:\n  try:\n    i=Image.open(f).convert('RGBA');i.thumbnail((320,320));i=nofloor(i);a=i.getchannel('A')\n    m=Image.eval(i.convert('L'),lambda v:255 if v<235 else 0) if a.getextrema()[0]>=250 else Image.eval(a,lambda v:255 if v>40 else 0)\n    b=m.getbbox();x0,y0,x1,y1=b;mp=m.load();w=x1-x0;h=y1-y0\n    top=[next((y for y in range(y0,y1) if mp[x,y]),y1) for x in range(x0,x1)];tx=min(range(w),key=lambda k:top[k])\n    low=lambda xa,xb:max(next((y for y in range(y1-1,y0-1,-1) if mp[x,y]),y0) for x in range(xa,xb))\n    t=max(1,w//3);out.append([w/h,tx/w,low(x0,x0+t)-low(x1-t,x1)])\n  except Exception: out.append(None)\nprint(json.dumps(out))`;
// a 360 set (frames 0..N): the frame seen from the front left, like the mockups. The widest frames are the two side views; the one whose
// handlebar (its highest point) is further left faces left. Turning from it, the way where the near (left) end sits lower is towards the front;
// stop at the first frame about 4/5 as wide as the side view.
async function pick360(tpl, start, pad, ext, hd = {}) {
  if (!PY) return null;
  const url = n => tpl + String(n).padStart(pad, '0') + '.' + ext, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'b360-')), have = new Map();
  const fetchN = async ns => { await Promise.all(ns.filter(n => !have.has(n)).map(async n => { const b = await get(url(n), 20000, 12e6, hd); have.set(n, kindOf(b) ? b : null); })); };
  const feats = ns => { const L = ns.filter(n => have.get(n)); L.forEach(n => fs.writeFileSync(path.join(tmp, n + '.i'), have.get(n))); const r = spawnSync(PY, ['-I', '-c', FEAT, ...L.map(n => path.join(tmp, n + '.i'))], { timeout: 60000 }); let o = []; try { o = JSON.parse(String(r.stdout)); } catch {} const m = new Map(); L.forEach((n, i) => o[i] && m.set(n, o[i])); return m; };
  try {
    await fetchN([0, 1, 2].map(k => start + k)); if (!have.get(start)) return null;
    let N = 0; for (let n = start; n < start + 80; n += 4) { await fetchN([n, n + 1, n + 2, n + 3]); if (![n, n + 1, n + 2, n + 3].some(k => have.get(k))) break; N = n + 4; }
    const all = [...have.keys()].filter(n => have.get(n)).sort((p, q) => p - q); if (all.length < 8) return null;
    const F = feats(all), R = all.filter(n => F.has(n)); if (R.length < 8) return null;
    const rs = R.map(n => F.get(n)[0]); if (Math.max(...rs) - Math.min(...rs) < 0.4) return null;   // a floor or backdrop hides the turn
    const L = R.length, far = (i, j) => Math.min(Math.abs(i - j), L - Math.abs(i - j)) >= L / 4, i1 = rs.indexOf(Math.max(...rs));
    const i2 = rs.reduce((b, v, i) => far(i, i1) && (b < 0 || v > rs[b]) ? i : b, -1); if (i2 < 0 || rs[i2] < 1.2) return null;
    const peaks = [R[i1], R[i2]];
    const S = peaks.sort((p, q) => F.get(p)[1] - F.get(q)[1])[0], si = R.indexOf(S), side = F.get(S)[0];
    for (const dir of [1, -1]) {
      if (!([1, 2, 3].reduce((t, k) => t + F.get(R[(si + dir * k + L * 4) % L])[2], 0) > 0)) continue;
      for (let k = 1; k < R.length / 4; k++) { const n = R[(si + dir * k + R.length * 4) % R.length], f = F.get(n); if (f[0] <= side * 0.82) return { b: have.get(n), src: url(n) }; }
    }
    return null;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
function studio(buf) { if (!PY) return false; try { const r = spawnSync(PY, ['-I', '-c', STUDIO], { input: buf, timeout: 30000 }); return String(r.stdout || '').trim() === 'Y'; } catch { return false; } }
const SHRINK = NOFLOOR + `import sys\nfrom PIL import Image\ni=Image.open(sys.argv[1]);i=nofloor(i.convert('RGBA'))\nif len(sys.argv)>3 and sys.argv[3]=='1': i=i.transpose(Image.FLIP_LEFT_RIGHT)\nfrom PIL import ImageDraw,ImageChops\nW,H=i.size;wb=Image.new('RGBA',(W,H),(255,255,255,255));wb.alpha_composite(i)\nif i.getchannel('A').getextrema()[0]>=250:\n  i=wb;g=i.convert('RGB');cs=[g.getpixel(p) for p in ((0,0),(W-1,0),(0,H-1),(W-1,H-1))]\n  if all(min(c)>=235 for c in cs):\n    for p in ((0,0),(W-1,0),(0,H-1),(W-1,H-1)): ImageDraw.floodfill(g,p,(1,254,3),thresh=90)\n    R,G,B=g.split();k=ImageChops.multiply(ImageChops.multiply(R.point(lambda v:255 if v==1 else 0),G.point(lambda v:255 if v==254 else 0)),B.point(lambda v:255 if v==3 else 0))\n    r,gg,bb=i.convert('RGB').split();mn=ImageChops.darker(ImageChops.darker(r,gg),bb);mx=ImageChops.lighter(ImageChops.lighter(r,gg),bb);k=ImageChops.lighter(k,ImageChops.multiply(mn.point(lambda v:255 if v>=246 else 0),ImageChops.subtract(mx,mn).point(lambda v:255 if v<=10 else 0)))\n    sh=ImageChops.invert(i.convert('L')).point(lambda v:min(255,int(v*1.4)))\n    al=Image.composite(sh,Image.new('L',(W,H),255),k);i=Image.composite(Image.new('RGBA',(W,H),(0,0,0,255)),i,k);from PIL import ImageFilter;i.putalpha(al.filter(ImageFilter.MinFilter(3)))\nb=i.getchannel('A').getbbox() if i.getchannel('A').getextrema()[0]<250 else Image.eval(i.convert('L'),lambda v:255 if v>18 else 0).getbbox()\nif b:\n  x0,y0,x1,y1=b;p=12;i=i.crop((max(0,x0-p),max(0,y0-p),min(i.width,x1+p),min(i.height,y1+p)))\ni.thumbnail((900,900))\ni.save(sys.argv[2],'WEBP',quality=82,method=5)`;
function shrink(py, buf, dir, flip = false) {
  if (!py) return buf;
  const a = path.join(dir, crypto.randomBytes(6).toString('hex') + '.in'), o = a.replace(/\.in$/, '.webp');
  try { fs.writeFileSync(a, buf); const r = spawnSync(py, ['-I', '-c', SHRINK, a, o, flip ? '1' : '0'], { timeout: 60000 }); if (r.status === 0 && fs.existsSync(o)) return fs.readFileSync(o); } catch {} finally { fs.rmSync(a, { force: true }); fs.rmSync(o, { force: true }); }
  return buf;
}

const VER = 6;   // raise when the finder changes, so old photos are found again
export function bikeImg({ photoDir, store, stateVal, python = '', log = console.log }) {
  PY = python;
  const dir = path.join(photoDir, 'bikes'), busy = new Map();
  const key = (b, m, c) => [b, m, c || ''].map(x => String(x || '').trim().toLowerCase()).join('|');
  async function find({ b, m, c, raw, y }) {
    y = String(y || '').replace(/\D/g, '').slice(0, 4); b = String(b || '').slice(0, 40); m = String(m || '').slice(0, 80); c = String(c || '').slice(0, 40); raw = String(raw || '').slice(0, 80);
    const k = key(b, m, c), have = (stateVal('bikePh') || {})[k];
    const was = have && store.kvGet('bikeimg', k);   // 27n: a photo found by an older finder (maybe the wrong colour) is looked for again; staff uploads stay
    if (have && !(was && was.src && (was.v || 0) < VER && was.url === have)) return { url: have, key: k };
    if (!BWB[b]) return { none: 'brand not done yet', key: k };
    const miss = store.kvGet('bikeimg', k); if (miss && miss.none && miss.v === VER && Date.now() - Date.parse(miss.at) < 7 * 864e5) return { none: miss.none, key: k };
    if (busy.has(k)) return busy.get(k);
    const job = (async () => {
      const r = await findAny(b, m, raw + ' ' + c, y);
      if (!r || !r.b) { store.kvSet('bikeimg', k, { v: VER, at: new Date().toISOString(), none: (r && r.none) || 'not found' }); return { none: (r && r.none) || 'not found', key: k }; }
      fs.mkdirSync(dir, { recursive: true }); const buf = shrink(python, r.b, dir, r.flip);
      const kind = kindOf(buf), name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.' + kind, f = path.join(dir, name);
      if (!fs.existsSync(f)) { const tmp = f + '.tmp'; fs.writeFileSync(tmp, buf); fs.renameSync(tmp, f); }
      const url = '/api/bikeimg/' + name, P = { ...(stateVal('bikePh') || {}) }; P[k] = url;
      store.write({ bikePh: JSON.stringify(P) });
      store.kvSet('bikeimg', k, { v: VER, at: new Date().toISOString(), src: r.src, slug: r.slug, colour: r.colour, url });
      log(new Date().toISOString(), 'bike photo', k, '<-', r.src);
      return { url, key: k };
    })().finally(() => busy.delete(k));
    busy.set(k, job); return job;
  }
  const file = name => /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(name) && fs.existsSync(path.join(dir, name)) ? path.join(dir, name) : null;
  return { find, file };
}
