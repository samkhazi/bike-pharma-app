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
