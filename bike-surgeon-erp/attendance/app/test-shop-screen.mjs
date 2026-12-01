// The shop screen in Chrome (.github/workflows/attendance-app.yml): the page as the server has it, face-api from the
// page's own address (served here from the npm copy make-web.sh fetched), a pretend server, and a still photo of a face as
// the camera (a public-domain NASA portrait, downloaded for this test only and never kept in the repo).
// Sam 1 Dec: "the camera gets stuck, nothing shows, blinking does nothing; the old black app marked at once".
//   1. the face check gets ready; a browser tab shows "Install app"
//   2. Mark Entry: the camera finds the face, draws the green box and sends the mark at once (no blink); time printed
//   3. the server says "face did not match" once: the screen tries again by itself and the second try is sent
//   4. blink check on: a photo never blinks, so no mark, but the screen keeps drawing and Cancel closes it
// usage: node test-shop-screen.mjs <attendance/web> <make-web output: face-api.min.js + models> <face photo> [shots dir]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire((process.env.PW_DIR || process.cwd()) + '/');
const { chromium } = require('playwright');
const [WEB, BUNDLE, FACE, SHOTS = 'shots'] = process.argv.slice(2);
fs.mkdirSync(SHOTS, { recursive: true });
const CDN = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.12/dist/face-api.min.js';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };

// the pretend server: one staff member with a face, and the marks it gets
const srv = { blink: false, answers: [], marks: [], delay: 0 };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', () => {
    if (u.pathname === '/attendance/api/kiosk.php') {
      const a = u.searchParams.get('a');
      const send = (code, j) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(j)); };
      if (a === 'list') return send(200, { ok: true, date: '2026-12-01', name: 'Test screen', checks: { blink: srv.blink },
        office: { lat: 14.47387, lon: 75.88722, radius: 150 },
        staff: [{ id: 7, name: 'Test Staff', department: 'Service', face: 1, face_open: 0, next: 'entry', photo: null }] });
      if (a === 'mark') {
        const j = JSON.parse(body || '{}');
        srv.marks.push({ at: Date.now(), descriptor: (j.descriptor || []).length, blink: j.blink, photo: /^data:image\/jpeg;base64,/.test(j.photo || ''), lat: j.lat });
        const answer = srv.answers.shift() || { code: 200, json: { ok: true, message: 'Entry 10:00 AM · On time' } };
        return setTimeout(() => send(answer.code, answer.json), srv.delay);
      }
      return send(200, { ok: true });
    }
    if (u.pathname === '/attendance/__blank') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<!doctype html><title>t</title>'); }
    const rel = decodeURIComponent(u.pathname).replace(/^\/attendance\//, '').replace(/^$/, 'index.html') || 'index.html';
    if (rel.includes('..')) { res.writeHead(400); return res.end(); }
    let file = rel === 'face' ? FACE : path.join(WEB, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(BUNDLE, rel);
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/attendance/`;

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const problems = [];
let code = 0;
try {
  // where the face is in the photo: the camera picture is made so the face is in the middle, 45% of its width (like a
  // person at the tablet)
  const probe = await browser.newPage();
  await probe.goto(BASE + '__blank');
  await probe.addScriptTag({ path: path.join(BUNDLE, 'face-api.min.js') });
  const found = await probe.evaluate(async () => {
    await faceapi.nets.tinyFaceDetector.loadFromUri('models');
    const img = new Image(); img.src = 'face'; await img.decode();
    const d = await faceapi.detectSingleFace(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.3 }));
    return d ? { x: d.box.x, y: d.box.y, w: d.box.width, h: d.box.height, iw: img.width, ih: img.height } : null;
  });
  await probe.close();
  if (!found) throw new Error('no face in the test photo');
  console.log(`     the test photo: ${found.iw}x${found.ih}, face ${Math.round(found.w)} px wide`);

  const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 }, serviceWorkers: 'block',
    geolocation: { latitude: 14.47387, longitude: 75.88722, accuracy: 12 }, permissions: ['geolocation'] });
  await ctx.route(CDN, r => r.fulfill({ path: path.join(BUNDLE, 'face-api.min.js'), contentType: 'text/javascript' }));
  await ctx.addInitScript(f => {
    localStorage.setItem('bs_kiosk', JSON.stringify('test-screen'));
    window.__frames = 0;
    (function count() { window.__frames++; requestAnimationFrame(count); })();
    // the camera: the photo, the face in the middle, 640x480, 30 pictures a second
    navigator.mediaDevices.getUserMedia = async () => {
      const img = new Image(); img.src = 'face'; await img.decode();
      const c = document.createElement('canvas'); c.width = 640; c.height = 480;
      const g = c.getContext('2d'), s = 640 * 0.45 / f.w;
      const draw = () => { g.fillStyle = '#556'; g.fillRect(0, 0, 640, 480); g.drawImage(img, 320 - (f.x + f.w / 2) * s, 230 - (f.y + f.h / 2) * s, f.iw * s, f.ih * s); };
      draw(); setInterval(draw, 33);
      return c.captureStream(30);
    };
  }, found);
  const page = await ctx.newPage();
  // CPU_SLOW=6: a processor 6 times slower (like a cheap tablet), for a look at the times
  if (process.env.CPU_SLOW) await (await ctx.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.CPU_SLOW) });
  const logs = [];
  page.on('console', m => logs.push(m.text()));
  page.on('pageerror', e => problems.push('page error: ' + e.message));
  const frames = () => Promise.race([page.evaluate(() => window.__frames), new Promise(r => setTimeout(() => r(-1), 3000))]);
  const step = async (name, fn) => {
    try { await fn(); console.log('PASS ' + name); }
    catch (e) {
      await page.screenshot({ path: path.join(SHOTS, 'failed-' + name.replace(/\W+/g, '-').slice(0, 60) + '.png') }).catch(() => {});
      console.log('FAIL ' + name + ': ' + e.message); problems.push(name); throw e;
    }
  };
  const openMark = async () => {
    await page.locator('.st').first().click();
    await page.getByRole('button', { name: 'Mark Entry' }).click();
    return Date.now();
  };

  await step('the face check gets ready and a browser tab shows Install app', async () => {
    const t = Date.now();
    await page.goto(BASE);
    await page.locator('.st').first().waitFor({ timeout: 20000 });
    await page.locator('.inst').waitFor({ timeout: 5000 });
    for (let i = 0; i < 240 && !logs.some(l => /face check ready/.test(l)); i++) await page.waitForTimeout(250);
    const ready = logs.find(l => /face check ready/.test(l));
    if (!ready) throw new Error('the face check did not get ready: ' + logs.join(' | '));
    console.log(`     ${ready} (${Date.now() - t} ms after the page opened)`);
  });

  await step('Mark Entry: the face is found, the green box drawn and the mark sent at once, no blink', async () => {
    srv.delay = 1500;   // the server answers slowly: the camera with the box stays for the picture
    const tap = await openMark();
    const f0 = await frames();
    for (let i = 0; i < 100 && !srv.marks.length; i++) await page.waitForTimeout(100);
    if (!srv.marks.length) throw new Error('no mark sent in 10 s: ' + await page.locator('.cam .msg').textContent().catch(() => '?'));
    const ms = srv.marks[0].at - tap, f1 = await frames();
    await page.screenshot({ path: path.join(SHOTS, 'shop-1-mark-sent.png') });
    const m = srv.marks[0];
    if (m.descriptor !== 128 || !m.photo || m.blink !== 0 || m.lat == null) throw new Error('the mark is not complete: ' + JSON.stringify(m));
    if (f1 < 0) throw new Error('the page stopped answering (frozen)');
    const fps = (f1 - f0) / (ms / 1000);
    console.log(`     the mark was sent ${ms} ms after Mark Entry (camera start + face + check); the screen drew ${Math.round(fps)} pictures a second`);
    if (fps < (process.env.CPU_SLOW ? 3 : 10)) throw new Error('the screen drew only ' + fps.toFixed(1) + ' pictures a second while the face was checked');
    if (!(await page.locator('.cam .ov').count())) throw new Error('the camera screen closed before the server answered');
    const box = await page.evaluate(() => { const c = document.querySelector('.cam .ov'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let green = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 180 && d[i] < 120 && d[i + 2] < 180 && d[i + 3] > 0) green++; return green; });
    if (box < 200) throw new Error('no green box round the face (' + box + ' green points)');
    await page.getByText('Entry 10:00 AM · On time').waitFor({ timeout: 5000 });
    await page.screenshot({ path: path.join(SHOTS, 'shop-2-done.png') });
    await page.waitForTimeout(2800);   // the done message closes by itself
  });

  await step('the server says the face did not match once: the screen tries again by itself', async () => {
    srv.marks.length = 0; srv.delay = 0;
    srv.answers.push({ code: 400, json: { ok: false, retry: true, message: 'Face did not match. Look straight at the camera and try again.' } });
    await openMark();
    for (let i = 0; i < 150 && srv.marks.length < 2; i++) await page.waitForTimeout(100);
    if (srv.marks.length < 2) throw new Error(`only ${srv.marks.length} try sent`);
    await page.getByText('Entry 10:00 AM · On time').waitFor({ timeout: 5000 });
    console.log(`     second try sent ${srv.marks[1].at - srv.marks[0].at} ms after the first`);
    await page.waitForTimeout(2800);
  });

  await step('blink check on: a photo never blinks, no mark, the screen keeps drawing and Cancel closes it', async () => {
    srv.marks.length = 0; srv.blink = true;
    const listed = page.waitForResponse(r => r.url().includes('kiosk.php?a=list'));   // the fresh list (blink on), not the kept one
    await page.reload();
    await listed;
    await page.locator('.st').first().waitFor({ timeout: 20000 });
    await page.waitForTimeout(300);
    await openMark();
    await page.getByText('Now blink your eyes once').waitFor({ timeout: 15000 });
    const f0 = await frames(); await page.waitForTimeout(3000); const f1 = await frames();
    await page.screenshot({ path: path.join(SHOTS, 'shop-3-blink.png') });
    if (f0 < 0 || f1 < 0 || f1 - f0 < (process.env.CPU_SLOW ? 6 : 30)) throw new Error(`the screen drew ${f1 - f0} pictures in 3 s while waiting for the blink`);
    if (srv.marks.length) throw new Error('a photo marked with the blink check on');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.locator('.cam').waitFor({ state: 'detached', timeout: 5000 });
  });
  if (problems.length) throw new Error(problems.join('\n'));
  console.log('Shop screen: all steps passed');
} catch (e) {
  console.log(e.message);
  code = 1;
} finally {
  await browser.close();
  server.close();
}
process.exit(code);
