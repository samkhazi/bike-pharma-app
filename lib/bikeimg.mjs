// 27f (Sam 2026-12-05 "site se hi utha"): the customer's own bike photo, found once on the maker's website by brand + model + colour
// (the RC's colour name first), saved in data/photos/bikes and shown on every customer card with that bike. Sam was told the maker's
// terms limit the photos to personal use and chose to use them. One page and one photo per new bike + colour; nothing is hotlinked.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const words = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
async function get(url, ms = 25000, max = 12e6) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': UA, Accept: '*/*' }, redirect: 'follow' });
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
  const cw = words(colour), col = best([...sets.keys()], cw) || [...sets.keys()][0], files = sets.get(col);
  const frame = files.find(u => /-0\d\d\.(webp|png|jpe?g)$/i.test(u));
  const tries = frame ? ['021', '022', '000'].map(n => frame.replace(/-0\d\d\.(\w+)$/, '-' + n + '.$1')) : [files.find(u => /1\.(png|webp|jpe?g)$/i.test(u)) || files[0]];
  for (const u of tries) { const b = await get(RE + u); if (kindOf(b)) return { b, src: RE + u, slug, colour: col }; }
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
  const nm = best([...sets.keys()], words(colour), x => x.replace(/[_-]/g, ' ')) || [...sets.keys()][0], u = sets.get(nm).u;
  const b = await get(u); if (kindOf(b)) return { b, src: u, slug, colour: u.split('/').pop() };
  return { none: 'photo did not download', slug };
}

const FIND = { 'Royal Enfield': reFind, Honda: hoFind };
export const bikeImgBrands = Object.keys(FIND);

// smaller for phones: cut the empty margin, at most 900 px wide, WebP (keeps a see-through background); the maker's file as it is when Pillow is missing
const SHRINK = `import sys\nfrom PIL import Image\ni=Image.open(sys.argv[1]);i=i.convert('RGBA')\nb=i.getchannel('A').getbbox() if i.getchannel('A').getextrema()[0]<250 else Image.eval(i.convert('L'),lambda v:255 if v>18 else 0).getbbox()\nif b:\n  x0,y0,x1,y1=b;p=12;i=i.crop((max(0,x0-p),max(0,y0-p),min(i.width,x1+p),min(i.height,y1+p)))\ni.thumbnail((900,900))\ni.save(sys.argv[2],'WEBP',quality=82,method=5)`;
function shrink(py, buf, dir) {
  if (!py) return buf;
  const a = path.join(dir, crypto.randomBytes(6).toString('hex') + '.in'), o = a.replace(/\.in$/, '.webp');
  try { fs.writeFileSync(a, buf); const r = spawnSync(py, ['-I', '-c', SHRINK, a, o], { timeout: 60000 }); if (r.status === 0 && fs.existsSync(o)) return fs.readFileSync(o); } catch {} finally { fs.rmSync(a, { force: true }); fs.rmSync(o, { force: true }); }
  return buf;
}

export function bikeImg({ photoDir, store, stateVal, python = '', log = console.log }) {
  const dir = path.join(photoDir, 'bikes'), busy = new Map();
  const key = (b, m, c) => [b, m, c || ''].map(x => String(x || '').trim().toLowerCase()).join('|');
  async function find({ b, m, c, raw }) {
    b = String(b || '').slice(0, 40); m = String(m || '').slice(0, 80); c = String(c || '').slice(0, 40); raw = String(raw || '').slice(0, 80);
    const k = key(b, m, c), have = (stateVal('bikePh') || {})[k];
    if (have) return { url: have, key: k };
    if (!FIND[b]) return { none: 'brand not done yet', key: k };
    const miss = store.kvGet('bikeimg', k); if (miss && miss.none && Date.now() - Date.parse(miss.at) < 7 * 864e5) return { none: miss.none, key: k };
    if (busy.has(k)) return busy.get(k);
    const job = (async () => {
      const r = await FIND[b](m, raw + ' ' + c);
      if (!r || !r.b) { store.kvSet('bikeimg', k, { at: new Date().toISOString(), none: (r && r.none) || 'not found' }); return { none: (r && r.none) || 'not found', key: k }; }
      fs.mkdirSync(dir, { recursive: true }); const buf = shrink(python, r.b, dir);
      const kind = kindOf(buf), name = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32) + '.' + kind, f = path.join(dir, name);
      if (!fs.existsSync(f)) { const tmp = f + '.tmp'; fs.writeFileSync(tmp, buf); fs.renameSync(tmp, f); }
      const url = '/api/bikeimg/' + name, P = { ...(stateVal('bikePh') || {}) }; P[k] = url;
      store.write({ bikePh: JSON.stringify(P) });
      store.kvSet('bikeimg', k, { at: new Date().toISOString(), src: r.src, slug: r.slug, colour: r.colour, url });
      log(new Date().toISOString(), 'bike photo', k, '<-', r.src);
      return { url, key: k };
    })().finally(() => busy.delete(k));
    busy.set(k, job); return job;
  }
  const file = name => /^[a-f0-9]{32}\.(jpg|png|webp)$/.test(name) && fs.existsSync(path.join(dir, name)) ? path.join(dir, name) : null;
  return { find, file };
}
