// Speed on a weak network (Sam, 11 Dec 2026, 10:59 AM IST: "panel bahut slowly open ho raha hai, jahan light network aata hai
// wahan open hi nahi ho raha ... sab kuch fast karna hai"). Used by index.js for everything it sends:
// 1. Compression: every text answer (pages, the panels' JS and CSS, the data the pages ask for) goes out packed with brotli
//    (gzip for an old browser), usually 5 to 10 times smaller (the Admin panel's app.js: 600 KB becomes about 110 KB).
//    Pictures, video, PDFs and ZIPs are sent as they are (already packed).
// 2. Fonts from this server (/__gate/fonts.css): the panels asked Google for their fonts on every open, two more internet
//    addresses to find before a page could show; on a weak network that alone took seconds.
// 3. Every file a panel's page names (its JS, CSS, logos, pictures, also those with dots in the name or an old ?v=5) gets
//    ?v=<version of the file>, so the browser keeps it for a year and asks again only after an update changed it.
'use strict';
const zlib = require('node:zlib');
const { pipeline } = require('node:stream');

// ---------------- 1. compression ---------------------------------------------------------------------------------------
const TEXT_RE = /^\s*(?:text\/(?!event-stream)|application\/(?:json|javascript|x-javascript|xml|manifest\+json|ld\+json)|image\/svg\+xml)/i;
const MIN = 1024;   // a smaller answer gains nothing
// br or gzip from the browser's Accept-Encoding ('' = send as it is); q=0 means "not this one"
function pickEnc(req) {
  if (!req || req.method === 'HEAD') return '';
  const ok = {};
  for (const part of String(req.headers['accept-encoding'] || '').split(',')) {
    const [name, ...ps] = part.trim().toLowerCase().split(';');
    if (!name) continue;
    const q = ps.map(p => p.trim().match(/^q=([0-9.]+)$/)).find(Boolean);
    ok[name] = q ? Number(q[1]) > 0 : true;
  }
  if (ok.br) return 'br';
  if (ok.gzip) return 'gzip';
  return '';
}
const head = (h, k) => { const v = h[k]; return Array.isArray(v) ? v.join(', ') : v == null ? '' : String(v); };
// may this answer be packed? (status, headers as they will be sent)
function packable(status, h) {
  if (status !== 200 && status !== 201) return false;
  if (head(h, 'content-encoding') || head(h, 'content-range')) return false;
  if (!TEXT_RE.test(head(h, 'content-type'))) return false;
  if (/no-transform/i.test(head(h, 'cache-control'))) return false;
  const len = head(h, 'content-length');
  return !(len !== '' && Number(len) < MIN);
}
function addVary(v, what) {
  const parts = String(v || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!parts.some(p => p.toLowerCase() === what.toLowerCase() || p === '*')) parts.push(what);
  return parts.join(', ');
}
// the headers of a packed answer: no length (it is sent in pieces), the packing named, a weak ETag (the bytes differ)
function packedHead(h, enc) {
  const out = { ...h };
  delete out['content-length'];
  out['content-encoding'] = enc;
  out.vary = addVary(out.vary, 'Accept-Encoding');
  if (out.etag && !/^W\//.test(String(out.etag))) out.etag = 'W/' + out.etag;
  return out;
}
const packer = (enc, size) => enc === 'br'
  ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, ...(size > 0 ? { [zlib.constants.BROTLI_PARAM_SIZE_HINT]: size } : {}) } })
  : zlib.createGzip({ level: 6 });
// a stream (a panel's answer) to the browser, packed when it can be
function pipeOut(req, res, status, h, src) {
  const enc = pickEnc(req);
  if (!enc || !packable(status, h)) { res.writeHead(status, h); return src.pipe(res); }
  res.writeHead(status, packedHead(h, enc));
  pipeline(src, packer(enc, Number(head(h, 'content-length')) || 0), res, e => { if (e && !res.destroyed) res.destroy(); });
}
// a whole answer (string or Buffer) to the browser, packed when it can be
function sendOut(req, res, status, h, body) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'utf8');
  const enc = pickEnc(req), hh = { ...h, 'content-length': buf.length };
  if (!enc || !packable(status, hh)) { res.writeHead(status, hh); return res.end(req && req.method === 'HEAD' ? undefined : buf); }
  const z = enc === 'br'
    ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } })
    : zlib.gzipSync(buf, { level: 6 });
  const out = packedHead(hh, enc); out['content-length'] = z.length;
  res.writeHead(status, out); res.end(z);
}

// ---------------- 2. fonts from this server -----------------------------------------------------------------------------
// The panels' and the front door's pages use Plus Jakarta Sans and JetBrains Mono; a Google Fonts link with only these
// two is changed to /__gate/fonts.css (the same fonts, kept here). Any other font link stays as it was.
const OWN_FONTS = new Set(['Plus Jakarta Sans', 'JetBrains Mono']);
const FONT_LINK = /<link\b[^>]*\bhref="(https:\/\/fonts\.googleapis\.com\/css2?\?[^"]*)"[^>]*>/gi;
const PRECONNECT = /<link\b[^>]*\brel="preconnect"[^>]*\bhref="https:\/\/fonts\.(?:googleapis|gstatic)\.com"[^>]*>\s*/gi;
function ownFonts(html, cssHref) {
  let swapped = false;
  const out = html.replace(FONT_LINK, (m, href) => {
    let fams = [];
    try { fams = new URL(href.replace(/&amp;/g, '&')).searchParams.getAll('family').map(f => f.split(':')[0].replace(/\+/g, ' ').trim()); } catch { return m; }
    if (!fams.length || !fams.every(f => OWN_FONTS.has(f))) return m;
    swapped = true;
    return `<link rel="stylesheet" href="${cssHref}">`;
  });
  return swapped ? out.replace(PRECONNECT, '') : out;
}
// a page's Content-Security-Policy that allows fonts only from Google: this server's own fonts too
function cspFonts(csp) {
  if (!csp) return csp;
  return String(csp).split(';').map(d => {
    const t = d.trim();
    if (!/^font-src\b/i.test(t) || /'self'/.test(t)) return d;
    return d.replace(/font-src/i, "font-src 'self'");
  }).join(';');
}

// ---------------- 3. every file of a panel's page kept by version --------------------------------------------------------
// src="..." / href="..." of the page that name a file of the panel itself: a relative or /path, a file type the browser
// keeps (js, css, svg, png, jpg, webp, ico, woff/woff2), with no query or only an old ?v=. Not the front door's own
// (/__gate/, already versioned) and not another panel's (/p/...).
const ASSET_ATTR = /((?:src|href)=")((?:(?:\.{1,2}\/)+|\/)?(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_-][A-Za-z0-9_.-]*\.(?:js|css|svg|png|jpe?g|webp|ico|woff2?))(\?v=[A-Za-z0-9._-]{1,24})?"/g;
// the panel's own path of a file the page names: '/' + its path, or null when it is not the panel's
function assetPath(ref, pagePath) {
  if (/^\/\//.test(ref)) return null;
  let p;
  try { p = new URL(ref, 'http://panel' + (pagePath && pagePath.startsWith('/') ? pagePath : '/')).pathname; } catch { return null; }
  if (p.startsWith('/__gate/') || p.startsWith('/p/') || p.includes('..')) return null;
  return p;
}
// verOf(path) -> Promise of the version ('' when the panel does not have the file)
async function versionAll(html, pagePath, verOf) {
  const found = new Map();
  for (const m of html.matchAll(ASSET_ATTR)) { const p = assetPath(m[2], pagePath); if (p && !found.has(p)) found.set(p, ''); }
  await Promise.all([...found.keys()].map(async p => { found.set(p, await verOf(p).catch(() => '')); }));
  return html.replace(ASSET_ATTR, (m, a, ref, old) => {
    const p = assetPath(ref, pagePath), v = p && found.get(p);
    return v ? `${a}${ref}?v=${v}"` : m;
  });
}
// a file of a panel with no version in its address (named by its JS, such as the counters' brand logos): pictures and fonts
// are kept 10 minutes and then used at once while the browser checks for a newer one; JS and CSS are checked every time
const PIC_RE = /\.(?:png|jpe?g|webp|ico|svg|gif|woff2?)(?:\?|$)/i;

module.exports = { pickEnc, packable, pipeOut, sendOut, ownFonts, cspFonts, versionAll, assetPath, PIC_RE, TEXT_RE };
