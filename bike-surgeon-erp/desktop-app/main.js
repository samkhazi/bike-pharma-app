'use strict';
// Bike Surgeon desktop app (Sam 16 Dec): the same panels and logins as in Chrome, but from the SHOP SERVER on the LAN,
// so bills, stock, job cards and Moto Lab keep working when the internet is slow or off. No shop server found = the
// online panel (as in Chrome). Nothing to set: it finds the shop server by itself and remembers it.
const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('node:path'), fs = require('node:fs');
const { find, isShop, PORT } = require('./find');
const ONLINE = 'https://panel.bikesurgeon.online';

if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
const CFG = () => path.join(app.getPath('userData'), 'shop.json');
const load = () => { try { return JSON.parse(fs.readFileSync(CFG(), 'utf8')); } catch { return {}; } };
const save = o => { try { fs.writeFileSync(CFG(), JSON.stringify(o)); } catch { /* next time */ } };

let win = null, base = null, mode = '';   // base: http://<shop>:3022 or ONLINE
function line(text, color) { if (win) win.webContents.send('bs-line', text, color); }

async function connect(first) {
  if (first) win.loadFile(path.join(__dirname, 'start.html'));
  const cfg = load();
  const host = await find(cfg.host);
  if (host) { save({ ...cfg, host }); base = `http://${host}:${PORT}`; mode = 'shop'; }
  else { base = ONLINE; mode = 'online'; }
  await win.loadURL(base + '/');
}

// every 10 s: the shop's internet (shop mode), or is the shop server back (online mode: then switch back to it)
async function watch() {
  try {
    if (mode === 'shop') {
      const r = await fetch(base + '/__gate/link', { signal: AbortSignal.timeout(3000) }).then(r => r.json());
      if (r.internet) line('', ''); else line('Internet is off at the shop: work goes on here; WhatsApp messages go when it is back.', '#FFC107');
    } else if (mode === 'online') {
      const h = load().host;
      if (h && await isShop(h, 1500)) { line('', ''); return connect(false); }
      line('Shop server not found on this network: this is the online panel (it needs the internet).', '#d32f2f');
    }
  } catch {
    if (mode === 'shop') { line('The shop server does not answer: is the shop server PC on? Trying again...', '#d32f2f');
      const h = load().host; if (!(h && await isShop(h, 1500))) { const n = await find(null); if (n) { save({ ...load(), host: n }); base = `http://${n}:${PORT}`; return win.loadURL(base + '/'); } } }
  }
}

function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1366, height: 800, show: false, title: 'Bike Surgeon', backgroundColor: '#ffffff',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false } });
  win.maximize(); win.show();
  win.on('page-title-updated', e => { e.preventDefault(); win.setTitle('Bike Surgeon' + (mode === 'shop' ? '' : ' (online)')); });
  // other websites (maps, WhatsApp links) open in the normal browser; downloads (PDF, Excel) ask where to save as in Chrome
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (base && url.startsWith(base)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    shell.openExternal(url); return { action: 'deny' };
  });
  win.webContents.on('did-fail-load', (_e, code, _d, url, isMain) => { if (isMain && code !== -3) setTimeout(() => connect(false), 3000); });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F5' || (i.control && i.key.toLowerCase() === 'r')) { win.webContents.reload(); e.preventDefault(); }
    if (i.control && (i.key === '=' || i.key === '+')) win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5);
    if (i.control && i.key === '-') win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5);
    if (i.control && i.key === '0') win.webContents.setZoomLevel(0);
  });
  connect(true);
  setInterval(watch, 10000);
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
