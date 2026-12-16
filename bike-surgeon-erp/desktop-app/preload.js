'use strict';
// A thin line on top of every screen: internet off at the shop (work goes on; WhatsApp waits), or the shop server not
// reachable (only showing). Nothing when all is well.
const { ipcRenderer } = require('electron');
let bar = null;
function show(text, color) {
  if (!document.body) return;
  if (!text) { if (bar) { bar.remove(); bar = null; } return; }
  if (!bar) { bar = document.createElement('div'); bar.id = 'bs-desk-line';
    bar.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;font:600 12px system-ui,sans-serif;padding:3px 10px;text-align:center;pointer-events:none';
    document.body.appendChild(bar); }
  bar.textContent = text; bar.style.background = color; bar.style.color = color === '#FFC107' ? '#111' : '#fff';
}
if (window.top === window) ipcRenderer.on('bs-line', (_e, t, c) => show(t, c));

// Printing (16 Dec): window.print() in any frame (a sticker frame or a bill page) goes to the app, which prints it with no
// dialog on the printer chosen once for that kind (stickers and bills have their own printer).
const { contextBridge, webFrame } = require('electron');
try {
  contextBridge.exposeInMainWorld('bsDeskPrint', (kind, html) => ipcRenderer.invoke('bs-print', kind, html));
  webFrame.executeJavaScript(`(() => {
    const kind = () => { try { const f = window.frameElement; return f && f.classList.contains('stkfr') ? 'sticker' : 'bill'; } catch { return 'bill'; } };
    window.print = () => {
      const d = document.documentElement.cloneNode(true);
      const b = document.createElement('base'); b.href = location.href.startsWith('about:') ? (parent.location.href) : location.href;
      const h = d.querySelector('head') || d; h.insertBefore(b, h.firstChild);
      d.querySelectorAll('script').forEach(s => s.remove());
      const k = kind();
      window.bsDeskPrint(k, '<!DOCTYPE html>' + d.outerHTML).then(ok => {
        if (ok !== false) window.dispatchEvent(new Event('afterprint'));
      });
    };
  })()`);
} catch { /* a frame that cannot take it prints as before */ }
