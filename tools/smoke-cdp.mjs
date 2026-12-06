// Looks inside the app screen on the emulator through WebView DevTools (test APK only) and writes <out>/<name>.json.
//   node tools/smoke-cdp.mjs <out folder> <port> <name>
import { writeFile } from 'node:fs/promises';

const [out, port = '9222', name = 'checks'] = process.argv.slice(2);
const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = list.find((t) => t.type === 'page' && /bikepharma\.com\/app\.html/.test(t.url)) || list.find((t) => t.type === 'page');
if (!page) throw new Error('no page in the app');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = () => bad(new Error('DevTools socket failed')); });
let n = 0;
const waits = {};
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waits[m.id]) { waits[m.id](m); delete waits[m.id]; }
};
const send = (method, params) => new Promise((ok) => { const id = ++n; waits[id] = ok; ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, timeout: 8000 });
  return r.result?.exceptionDetails ? { error: r.result.exceptionDetails.text } : r.result?.result?.value;
};

const checks = await ev(`(async () => {
  const nav = performance.getEntriesByType('navigation')[0];
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]);
  const vp = document.getElementById('vp');
  return {
    url: location.href,
    title: document.title,
    userAgent: navigator.userAgent,
    appHelpers: !!(window.BPNative && window.BPNative.android === true),
    appVersion: window.BPNative ? window.BPNative.version : null,
    otpFromSms: 'OTPCredential' in window,
    voiceSearch: typeof (window.SpeechRecognition || window.webkitSpeechRecognition),
    share: typeof navigator.share,
    print: String(window.print).includes('[native code]') ? 'browser' : 'app',
    oldCopyMarker: !!window.__oldCopy,
    screenTextLength: vp ? vp.textContent.trim().length : 0,
    firstWords: (document.body ? document.body.innerText : '').trim().replace(/\\s+/g, ' ').slice(0, 240),
    timing: nav ? { domReadyMs: Math.round(nav.domContentLoadedEventEnd), loadMs: Math.round(nav.loadEventEnd), type: nav.type } : null,
    fontsLoaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '') + ' ' + f.weight),
    theme: document.documentElement.dataset.theme || null,
    viewport: innerWidth + 'x' + innerHeight + ' @' + devicePixelRatio,
  };
})()`);
await writeFile(`${out}/${name}.json`, JSON.stringify(checks, null, 1));
console.log(name, JSON.stringify(checks).slice(0, 600));
ws.close();
