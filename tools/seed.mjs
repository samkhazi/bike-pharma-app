// Puts the app screens (bikepharma.com/app.html as it is live now, with the server's ETag) and their Google fonts
// into the app, so a new install opens at once, even without the internet. The app later asks the server only
// "has it changed?" and fetches newer copies by itself.
//   node tools/seed.mjs android/app/src/main/assets      (the GitHub build runs this before building)
// When the live site cannot be reached, public/app.html from the `website` branch is used (with no ETag: the app's
// first check then fetches the live copy).
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const out = process.argv[2];
if (!out) throw new Error('usage: node tools/seed.mjs <assets folder>');
const PAGE = 'https://bikepharma.com/app.html';
// what the app itself sends (Android WebView), so Google gives the same font files the app will ask for
const UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 8 Build/AP4A.250105.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) '
  + 'Version/4.0 Chrome/131.0.6778.200 Mobile Safari/537.36 BikePharmaApp-Android';
// font subsets the app screens use (English, Hindi, Kannada) + the icon font; others come on first use
const KEEP = new Set(['latin', 'latin-ext', 'devanagari', 'kannada', 'fallback']);
const good = (b) => b.length >= 200000 && b.subarray(-2048).toString('latin1').toLowerCase().includes('</html>');

let html;
let etag = '';
let from = 'live';
try {
  const r = await fetch(PAGE, { headers: { 'user-agent': UA, accept: 'text/html', 'accept-encoding': 'gzip', 'cache-control': 'no-cache' } });
  const b = Buffer.from(await r.arrayBuffer());
  const type = r.headers.get('content-type') || '';
  if (r.status !== 200 || !type.startsWith('text/html') || !good(b)) throw new Error(`HTTP ${r.status}, ${type}, ${b.length} bytes`);
  html = b;
  etag = r.headers.get('etag') || '';
} catch (e) {
  console.log(`The live app.html could not be read (${e.message}); using the website branch.`);
  execFileSync('git', ['fetch', '-q', '--depth', '1', 'origin', 'website']);
  html = execFileSync('git', ['show', 'FETCH_HEAD:public/app.html'], { maxBuffer: 64 << 20 });
  from = 'website-branch';
  if (!good(html)) throw new Error('public/app.html on the website branch does not look right');
}
await mkdir(`${out}/app`, { recursive: true });
await writeFile(`${out}/app/app.html`, html);
await writeFile(`${out}/app/app.json`, JSON.stringify({ etag, from, at: new Date().toISOString(), bytes: html.length }, null, 1));
console.log(`app.html: ${html.length} bytes from ${from}, ETag ${etag || '(none)'}`);

// ---- fonts: the stylesheets the page links and the font files they name (as the app's FontCache keeps them)
const name = (u) => createHash('sha1').update(u).digest('hex').slice(0, 20);
const page = html.toString('utf8');
const sheets = [...new Set([...page.matchAll(/<link[^>]+href="(https:\/\/fonts\.googleapis\.com\/css2?\?[^"]+)"/g)]
  .map((m) => new URL(m[1].replace(/&amp;/g, '&')).href))];
await rm(`${out}/fonts`, { recursive: true, force: true });
await mkdir(`${out}/fonts`, { recursive: true });
const index = {};
let bytes = 0;
for (const su of sheets) {
  try {
    const r = await fetch(su, { headers: { 'user-agent': UA } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const css = await r.text();
    const f = `${name(su)}.css`;
    await writeFile(`${out}/fonts/${f}`, css);
    index[su] = { file: f, type: 'text/css; charset=utf-8' };
    for (const m of css.matchAll(/(?:\/\*\s*([\w-]+)\s*\*\/\s*)?@font-face\s*\{[^}]*?url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/g)) {
      const [, subset, fu] = m;
      if ((subset && !KEEP.has(subset)) || index[fu]) continue;
      const fr = await fetch(fu, { headers: { 'user-agent': UA } });
      if (!fr.ok) throw new Error(`HTTP ${fr.status} for ${fu}`);
      const b = Buffer.from(await fr.arrayBuffer());
      const ff = `${name(fu)}.font`;
      await writeFile(`${out}/fonts/${ff}`, b);
      index[fu] = { file: ff, type: fr.headers.get('content-type') || 'font/woff2' };
      bytes += b.length;
    }
  } catch (e) {
    console.log(`Font sheet left out (the app fetches it once on first use): ${su.slice(0, 90)}... ${e.message}`);
  }
}
await writeFile(`${out}/fonts/index.json`, JSON.stringify(index));
console.log(`fonts: ${sheets.length} sheets, ${Object.keys(index).length - sheets.length} font files, ${bytes} bytes`);
