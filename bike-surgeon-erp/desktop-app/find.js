'use strict';
// Finds the shop server on the LAN: the last address that worked, else every address of this PC's own networks (/24),
// port 3022, the front door that says it is the shop server (/__gate/link mode "shop"). No setting for the staff.
const os = require('node:os');
const PORT = 3022;

async function isShop(host, ms = 900) {
  try {
    const r = await fetch(`http://${host}:${PORT}/__gate/link`, { signal: AbortSignal.timeout(ms) });
    if (!r.ok) return false;
    const j = await r.json();
    return j && j.mode === 'shop';
  } catch { return false; }
}
function nets() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
    if (a.family !== 'IPv4' || a.internal || /^169\.254\./.test(a.address)) continue;
    out.push(a.address.split('.').slice(0, 3).join('.'));
  }
  return [...new Set(out)];
}
// every host of the PC's networks, 64 at a time; the first that answers wins
async function scan(prefixes = nets(), ms = 900) {
  const hosts = []; for (const p of prefixes) for (let i = 1; i < 255; i++) hosts.push(`${p}.${i}`);
  for (let i = 0; i < hosts.length; i += 64) {
    const part = hosts.slice(i, i + 64);
    const res = await Promise.all(part.map(h => isShop(h, ms).then(ok => ok ? h : null)));
    const hit = res.find(Boolean); if (hit) return hit;
  }
  return null;
}
async function find(last) {
  if (last && await isShop(last, 1500)) return last;
  return scan();
}
module.exports = { find, isShop, scan, nets, PORT };
