// Speed tests (Sam 11 Dec 2026, 10:59 AM IST: "panel bahut slowly open ho raha hai ... light network pe open hi nahi ho
// raha"): packed answers, the fonts from this server, every file of a panel's page kept by version.
'use strict';
process.env.PANELS_OFF = '';
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const zlib = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');

const BIG_JS = '// app\n' + 'function f(x){return x*2;}\n'.repeat(4000);
const BIG_JSON = JSON.stringify({ bills: Array.from({ length: 3000 }, (_, i) => ({ no: 'BS-' + i, amt: i * 10, cust: 'Customer ' + (i % 50) })) });
const PNG = fs.readFileSync(path.join(__dirname, '../public/ml-logo.png'));
const PAGE = `<!doctype html><html><head>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;family=JetBrains+Mono:wght@500;700&display=swap">
<link rel="stylesheet" href="app.css"><link rel="icon" href="favicon.svg">
</head><body><img src="brand-re.png"><script src="app.js" defer></script><script src="live.js?v=30"></script><script src="hls.light.min.js"></script>
<a href="https://example.com/x.js">x</a><script src="/__gate/inshell.js?v=0123456789"></script><script src="gone.js"></script>
<p>${'The Bike Surgeon admin page. '.repeat(60)}</p></body></html>`;
const PLAYER = '<!doctype html><html><head></head><body><script src="../../../hls.light.min.js"></script><script src="../player.js"></script></body></html>';
const OTHER_FONT = '<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@500&display=swap"></head><body>x</body></html>';
const files = { '/app.js': ['text/javascript', BIG_JS], '/app.css': ['text/css', 'body{color:red}'], '/favicon.svg': ['image/svg+xml', '<svg/>'],
  '/live.js': ['text/javascript', '// live'], '/hls.light.min.js': ['text/javascript', '// hls'], '/live/player.js': ['text/javascript', '// player'],
  '/brand-re.png': ['image/png', PNG] };
const asked = [];
function fakeAdmin() {
  const sessions = new Set();
  return http.createServer((req, res) => {
    let b = ''; req.on('data', d => { b += d; });
    req.on('end', () => {
      asked.push(req.url);
      const u = req.url.split('?')[0];
      if (req.method === 'POST' && u === '/api/login') { const t = 't' + Math.random(); sessions.add(t); res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `bs_admin=${t}; Path=/` }); return res.end('{"ok":true}'); }
      const csp = "default-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'";
      if (u === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp }); return res.end(PAGE); }
      if (u === '/live/player/3') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(PLAYER); }
      if (u === '/other') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp }); return res.end(OTHER_FONT); }
      if (files[u]) { res.writeHead(200, { 'content-type': files[u][0], etag: '"e1"' }); return res.end(req.method === 'HEAD' ? undefined : files[u][1]); }
      if (u === '/api/big') { res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', etag: 'W/"b1"' }); return res.end(BIG_JSON); }
      if (u === '/api/small') { res.writeHead(200, { 'content-type': 'application/json', 'content-length': 11 }); return res.end('{"ok":true}'); }   // as Express sends it
      if (u === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream' }); return res.end('data: ' + 'x'.repeat(5000) + '\n\n'); }
      if (u === '/api/raw') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-transform' }); return res.end(BIG_JSON); }
      if (u === '/report.pdf') { res.writeHead(200, { 'content-type': 'application/pdf' }); return res.end(Buffer.alloc(5000, 7)); }
      res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"none"}');
    });
  });
}

let base, port, jar = '';
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(s.address().port)));
test.before(async () => {
  process.env.PORT_ADMIN = await listen(fakeAdmin());
  Object.assign(process.env, { DB_FILE: ':memory:', GATE_KEY: 'test-key', GATE_OWNER_EMAIL: 'owner@shop.in', GATE_OWNER_PASSWORD: 'owner-pass-1', START_PIN: '1234' });
  const gate = require('../server/index.js').start(0);
  await new Promise(r => gate.on('listening', r));
  port = gate.address().port; base = `http://127.0.0.1:${port}`;
  const r = await fetch(base + '/__gate/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'owner@shop.in', password: 'owner-pass-1' }) });
  jar = r.headers.get('set-cookie').split(';')[0];
});
test.after(() => setTimeout(() => process.exit(0), 50));

// a raw request (fetch would unpack the answer itself): status, headers and the bytes as sent
function raw(p, { enc = 'br, gzip', method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { cookie: jar, ...(enc ? { 'accept-encoding': enc } : {}), ...headers } }, res => {
      const parts = []; res.on('data', d => parts.push(d)); res.on('end', () => resolve({ status: res.statusCode, h: res.headers, body: Buffer.concat(parts) }));
    });
    r.on('error', reject); r.end();
  });
}
const unpack = r => r.h['content-encoding'] === 'br' ? zlib.brotliDecompressSync(r.body).toString() : r.h['content-encoding'] === 'gzip' ? zlib.gunzipSync(r.body).toString() : r.body.toString();

test("a panel's big JS and data go packed (br, gzip for an older browser), the same text arrives; small, pictures, PDFs, streams as they are", async () => {
  const js = await raw('/p/admin/app.js');
  assert.equal(js.status, 200); assert.equal(js.h['content-encoding'], 'br');
  assert.equal(unpack(js), BIG_JS); assert.ok(js.body.length < BIG_JS.length / 5, `${js.body.length} bytes`);
  assert.match(js.h.vary, /Accept-Encoding/); assert.equal(js.h['content-length'], undefined); assert.equal(js.h.etag, 'W/"e1"');
  const gz = await raw('/p/admin/api/big', { enc: 'gzip, deflate' });
  assert.equal(gz.h['content-encoding'], 'gzip'); assert.deepEqual(JSON.parse(unpack(gz)), JSON.parse(BIG_JSON)); assert.equal(gz.h.etag, 'W/"b1"');
  const none = await raw('/p/admin/api/big', { enc: '' });
  assert.equal(none.h['content-encoding'], undefined); assert.equal(none.body.toString(), BIG_JSON);
  const q0 = await raw('/p/admin/api/big', { enc: 'br;q=0, gzip' });
  assert.equal(q0.h['content-encoding'], 'gzip');
  for (const p of ['/p/admin/api/small', '/p/admin/brand-re.png', '/p/admin/report.pdf', '/p/admin/api/events', '/p/admin/api/raw']) {
    const r = await raw(p); assert.equal(r.status, 200, p); assert.equal(r.h['content-encoding'], undefined, p);
  }
  assert.ok((await raw('/p/admin/brand-re.png')).body.equals(PNG));
  const head = await raw('/p/admin/app.js', { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.h['content-encoding'], undefined); assert.equal(head.body.length, 0);
  const miss = await raw('/p/admin/nothing.js');
  assert.equal(miss.status, 404); assert.equal(miss.h['content-encoding'], undefined);
});

test("a panel's page: every file it names gets the file's version (dots, old ?v=, images, ../ paths); fonts from this server", async () => {
  const pg = await raw('/p/admin/');
  assert.equal(pg.status, 200); assert.equal(pg.h['content-encoding'], 'br');
  const t = unpack(pg);
  for (const f of ['app.css', 'favicon.svg', 'brand-re.png', 'app.js', 'live.js', 'hls.light.min.js']) assert.match(t, new RegExp(`"${f.replace(/\./g, '\\.')}\\?v=[0-9a-f]{10}"`), f);
  assert.doesNotMatch(t, /live\.js\?v=30/);
  assert.match(t, /"gone\.js"/);                                         // a file the panel does not have stays as it was
  assert.match(t, /"https:\/\/example\.com\/x\.js"/);                    // another site's file stays as it was
  assert.match(t, /"\/__gate\/inshell\.js\?v=0123456789"/);              // the front door's own files are left alone
  assert.doesNotMatch(t, /fonts\.googleapis|fonts\.gstatic/);           // no Google: the link and both preconnects are gone
  assert.match(t, /<link rel="stylesheet" href="\/__gate\/fonts\.css\?v=[0-9a-f]{10}">/);
  assert.match(pg.h['content-security-policy'], /font-src 'self' https:\/\/fonts\.gstatic\.com/);
  assert.equal(pg.h['cache-control'], 'no-store');
  // the versioned files are kept a year; the same file without a version is checked every time
  const v = t.match(/app\.js\?v=([0-9a-f]{10})/)[1];
  const kept = await raw('/p/admin/app.js?v=' + v);
  assert.equal(kept.h['cache-control'], 'public, max-age=31536000, immutable'); assert.equal(unpack(kept), BIG_JS);
  assert.equal((await raw('/p/admin/app.js')).h['cache-control'], 'no-cache');
  // a picture named only by the panel's JS: 10 minutes, then shown at once while checked again
  assert.equal((await raw('/p/admin/brand-re.png')).h['cache-control'], 'public, max-age=600, stale-while-revalidate=2592000');
  // a page under a path: ../ names are worked out from the page's own address
  const pl = unpack(await raw('/p/admin/live/player/3'));
  assert.match(pl, /"\.\.\/\.\.\/\.\.\/hls\.light\.min\.js\?v=[0-9a-f]{10}"/); assert.match(pl, /"\.\.\/player\.js\?v=[0-9a-f]{10}"/);
  // another font (not ours) keeps its Google link
  assert.match(unpack(await raw('/p/admin/other')), /fonts\.googleapis\.com\/css2\?family=Archivo/);
});

test("the front door's own pages and fonts: no Google, fonts.css and the four font files kept a year; JSON packed", async () => {
  const sh = await raw('/');
  assert.equal(sh.status, 200);
  const t = unpack(sh);
  assert.doesNotMatch(t, /fonts\.googleapis|fonts\.gstatic/);
  assert.match(t, /\/__gate\/fonts\.css\?v=[0-9a-f]{10}/);
  const css = await raw(t.match(/\/__gate\/fonts\.css\?v=[0-9a-f]{10}/)[0]);
  assert.equal(css.status, 200); assert.match(css.h['cache-control'], /immutable/);
  const names = [...unpack(css).matchAll(/url\((\/__gate\/fonts\/[a-z-]+\.woff2)\)/g)].map(m => m[1]);
  assert.equal(names.length, 4);
  for (const n of names) {
    const f = await raw(n);
    assert.equal(f.status, 200, n); assert.equal(f.h['content-type'], 'font/woff2'); assert.match(f.h['cache-control'], /immutable/);
    assert.equal(f.h['content-encoding'], undefined);
    assert.ok(f.body.equals(fs.readFileSync(path.join(__dirname, '../public', n.slice(8)))), n);
  }
  assert.equal((await raw('/__gate/fonts/../index.js')).status === 200, false);
  for (const f of ['login.html', 'shell.html', 'logins.html', 'gaadi.html', 'fp.html', 'appdb.html', 'enq.html']) {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '../public', f), 'utf8'), /fonts\.googleapis|fonts\.gstatic/, f);
  }
  const login = await raw('/__gate/login', { headers: { cookie: '' } });
  assert.match(login.h['content-security-policy'] || '', /font-src 'self'/);
  const me = await raw('/__gate/me');
  assert.equal(me.status, 200);
  assert.equal(JSON.parse(unpack(me)).email, 'owner@shop.in');
});
