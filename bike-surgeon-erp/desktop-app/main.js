'use strict';
// Bike Surgeon desktop app (Sam 16 Dec): the same panels and logins as in Chrome, but from the SHOP SERVER on the LAN,
// so bills, stock, job cards and Moto Lab keep working when the internet is slow or off. No shop server found = the
// online panel (as in Chrome). Nothing to set: it finds the shop server by itself and remembers it.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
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

// printing: the printer for each kind (sticker, bill) is asked once and remembered; Ctrl+Shift+P asks again next time
const KIND = { sticker: 'stickers (label printer)', bill: 'bills and other pages' };
async function pickPrinter(kind) {
  const list = (await win.webContents.getPrintersAsync()).map(p => p.name);
  if (!list.length) { dialog.showMessageBox(win, { type: 'warning', message: 'No printer is set up in Windows on this PC.' }); return null; }
  const r = await dialog.showMessageBox(win, { type: 'question', title: 'Bike Surgeon', buttons: [...list, 'Cancel'], cancelId: list.length,
    message: 'Which printer for ' + KIND[kind] + '?', detail: 'Asked only once on this PC. To change it later press Ctrl + Shift + P.' });
  if (r.response >= list.length) return null;
  const cfg = load(); save({ ...cfg, printers: { ...(cfg.printers || {}), [kind]: list[r.response] } }); return list[r.response];
}
ipcMain.handle('bs-print', async (_e, kind, html) => {
  kind = KIND[kind] ? kind : 'bill';
  if (process.env.BS_DESK_PRINT_DUMP) { fs.appendFileSync(process.env.BS_DESK_PRINT_DUMP, kind + ' ' + html.length + ' ' + /stkfr-test|bill-test/.exec(html) + '\n'); return true; }   // test only
  let dev = (load().printers || {})[kind];
  const have = (await win.webContents.getPrintersAsync()).some(p => p.name === dev);
  if (!dev || !have) dev = await pickPrinter(kind);
  if (!dev) return false;
  const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, javascript: false } });
  try {
    await pw.loadURL('data:text/html;charset=utf-8;base64,' + Buffer.from(html).toString('base64'));
    await new Promise(r => setTimeout(r, 300));   // pictures and the barcode font
    return await new Promise(res => pw.webContents.print({ silent: true, deviceName: dev, printBackground: true,
      margins: { marginType: kind === 'sticker' ? 'none' : 'default' } }, ok => res(ok)));
  } finally { setTimeout(() => pw.destroy(), 1000); }
});

function create() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1366, height: 800, show: false, title: 'Bike Surgeon', backgroundColor: '#ffffff',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false, nodeIntegrationInSubFrames: true } });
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
    if (i.control && i.shift && i.key.toLowerCase() === 'p') { const c = load(); delete c.printers; save(c); line('The printers will be asked again at the next print.', '#FFC107'); setTimeout(() => line('', ''), 4000); }
  });
  connect(true);
  setInterval(watch, 10000);
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(create);
app.on('window-all-closed', () => app.quit());
