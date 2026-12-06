#!/usr/bin/env node
// Bike Pharma admin commands (run in the site folder):
//   node admin.mjs add-admin <email-or-mobile> "<name>" [--password <pw>]   first admin login (asks for the password)
//   node admin.mjs set-password <login> [--password <pw>]                   new password for any staff login
//   node admin.mjs list                                                      all logins
//   node admin.mjs staff-off <staff ID or login> [--to <staff ID or login>]    switch a staff login off; --to gives the other staff the same role
//   node admin.mjs has-admin                                                 exit 0 when an admin exists
//   node admin.mjs block <staff ID or mobile> [more ...]                     block for good: never logs in or signs up again ("This user is blocked.")
//   node admin.mjs unblock <staff ID or mobile> [more ...]                   take a block off (the login stays Inactive until Admin switches it on)
//   node admin.mjs clear-demo                                                remove the old demo shop data again (the server does it once by itself;
//                                                                            keeps logins, settings, real products and bills; a copy goes to data/)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openStore } from './lib/store.mjs';
import { removeDemoData } from './lib/cleanup.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
try { for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line); if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1'); } } catch (e) {}
const DATA_DIR = path.resolve(ROOT, process.env.DATA_DIR || 'data');
const args = process.argv.slice(2); const cmd = args[0];
const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const pos = args.filter((a, i) => i > 0 && !a.startsWith('--') && args[i - 1] !== '--password');
const normId = v => { v = String(v || '').trim().toLowerCase(); if (v.includes('@')) return v; const d = v.replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; };
const today = () => new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
function hashPw(pw) { const salt = crypto.randomBytes(16); const h = crypto.scryptSync(String(pw), salt, 32); return salt.toString('hex') + ':' + h.toString('hex'); }
function askHidden(q) {
  return new Promise(ok => {
    if (!process.stdin.isTTY) { let s = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', d => s += d); process.stdin.on('end', () => ok(s.trim())); return; }
    process.stdout.write(q); process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8'); let s = '';
    const on = c => { if (c === '\u0003') process.exit(1); if (c === '\r' || c === '\n') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', on); process.stdout.write('\n'); ok(s); } else if (c === '\u007f' || c === '\b') s = s.slice(0, -1); else s += c; };
    process.stdin.on('data', on);
  });
}
const store = openStore(DATA_DIR);
const state = k => { const r = store.stateGet(k); return r ? JSON.parse(r.json) : undefined; };
const accounts = () => state('accounts') || {};
const seed = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'lib', 'seed.json'), 'utf8'));

async function main() {
  if (cmd === 'has-admin') { const ok = Object.values(accounts()).some(a => a.role === 'admin'); console.log(ok ? 'admin exists' : 'no admin yet'); process.exit(ok ? 0 : 1); }
  if (cmd === 'list') {
    const a = accounts(); const pw = new Set(store.kvAll('pw').map(([k]) => k));
    for (const [id, x] of Object.entries(a)) console.log(`${id.padEnd(28)} ${String(x.role).padEnd(10)} ${String(x.name).padEnd(24)} ${x.status || ''}${pw.has(id) ? '  [password set]' : ''}`);
    if (!Object.keys(a).length) console.log('(no logins yet)');
    return;
  }
  if (cmd === 'add-admin' || cmd === 'add-staff') {
    const id = normId(pos[0]); const name = (pos[1] || '').trim();
    if (!id || !name) { console.error('usage: node admin.mjs add-admin <email-or-mobile> "<name>" [--password <pw>]'); process.exit(2); }
    const a = accounts();
    if (a[id] && a[id].role !== 'admin') { console.error(`${id} already exists as ${a[id].role}`); process.exit(2); }
    let pw = opt('--password'); if (!pw) { pw = await askHidden('Password for ' + id + ' (min 6 chars): '); }
    if (!pw || pw.length < 6) { console.error('password must be at least 6 characters'); process.exit(2); }
    if (store.rev() === 0) { const s = seed(); s.accounts = {}; const w = {}; for (const [k, v] of Object.entries(s)) w[k] = JSON.stringify(v); store.write(w); }
    const n = Object.values(a).filter(x => x.role === 'admin').length + 1; const sid = 'BP-HQ-ADM-' + String(n).padStart(3, '0');
    a[id] = a[id] || { role: 'admin', name, label: 'Admin', sub: 'Staff ID ' + sid, sid, status: 'active', joined: today() };
    a[id].name = name;
    store.write({ accounts: JSON.stringify(a) });
    store.kvSet('pw', id, hashPw(pw));
    console.log(`admin login ready: ${id}`);
    return;
  }
  if (cmd === 'set-password') {
    const id = normId(pos[0]); if (!id) { console.error('usage: node admin.mjs set-password <login> [--password <pw>]'); process.exit(2); }
    if (!accounts()[id]) { console.error(`${id} is not a login (create it in the app first: Admin > Users > New staff login)`); process.exit(2); }
    let pw = opt('--password'); if (!pw) pw = await askHidden('New password for ' + id + ': ');
    if (!pw || pw.length < 6) { console.error('password must be at least 6 characters'); process.exit(2); }
    store.kvSet('pw', id, hashPw(pw));
    for (const [t, s] of store.kvAll('sess')) if (s.uid === id) store.kvDel('sess', t);
    console.log('password updated for ' + id);
    return;
  }
  if (cmd === 'staff-off') {   // 21a: switch one staff login off for good and make sure another staff has the same role (so the same options)
    const a = accounts(); const find = v => { const u = String(v || '').trim().toUpperCase(); const e = Object.entries(a).find(([id, x]) => x && String(x.sid || '').toUpperCase() === u) || (a[normId(v)] ? [normId(v), a[normId(v)]] : null); return e; };
    const from = find(pos[0]); const toArg = opt('--to'); const to = toArg ? find(toArg) : null;
    if (!from) { console.error(`${pos[0] || '(nothing)'} is not a staff login. Run: node admin.mjs list`); process.exit(2); }
    if (toArg && !to) { console.error(`${toArg} is not a staff login. Nothing changed.`); process.exit(2); }
    if (from[1].role === 'admin') { console.error('an Admin login cannot be switched off here. Nothing changed.'); process.exit(2); }
    if (to && to[0] === from[0]) { console.error('both are the same login. Nothing changed.'); process.exit(2); }
    const off = new Set(state('staffOff') || []); off.add(from[0]); const w = {};
    if (to) {
      off.delete(to[0]);
      if (to[1].role !== from[1].role) { a[to[0]] = { ...to[1], role: from[1].role, label: from[1].label }; const sr = state('staffRole') || {}; sr[to[0]] = from[1].label; w.staffRole = JSON.stringify(sr); w.accounts = JSON.stringify(a); }
    }
    w.staffOff = JSON.stringify([...off]);
    const now = new Date(); const au = state('audit'); if (Array.isArray(au)) {
      const t = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) + ' · ' + now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
      au.unshift({ who: 'Server command', a: 'Login deactivated', e: from[1].sid || from[0], o: 'Active', n: 'Inactive', t });
      if (w.accounts) au.unshift({ who: 'Server command', a: 'Staff role changed', e: to[1].sid || to[0], o: to[1].label, n: from[1].label, t });
      w.audit = JSON.stringify(au);
    }
    store.write(w);
    let n = 0; for (const [t, s] of store.kvAll('sess')) if (s.uid === from[0]) { store.kvDel('sess', t); n++; }
    console.log(`login OFF: ${from[1].sid || ''} ${from[1].name} (${from[1].label}); ${n} open session(s) closed`);
    if (to) console.log(`${to[1].sid || ''} ${to[1].name}: ${w.accounts ? 'role changed ' + to[1].label + ' -> ' + from[1].label : 'already ' + to[1].label + ', same options, nothing to change'}; login is ON`);
    return;
  }
  if (cmd === 'block' || cmd === 'unblock') {   // 28b (Sam 2026-12-06 "permanently block"): the server refuses a blocked number at the
    // number box ("This user is blocked."), at login and on every request, on the website and in the Play Store app; Admin's Active switch cannot undo it
    if (!pos.length) { console.error(`usage: node admin.mjs ${cmd} <staff ID or mobile> [more ...]`); process.exit(2); }
    const a = accounts(), off = new Set(state('staffOff') || []), au = state('audit'), now = new Date(); let bad = 0, ch = 0;
    const t = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) + ' · ' + now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    for (const v of pos) {
      const u = String(v).trim().toUpperCase(), e = Object.entries(a).find(([, x]) => x && String(x.sid || '').toUpperCase() === u) || (a[normId(v)] ? [normId(v), a[normId(v)]] : null);
      const id = e ? e[0] : /^[6-9]\d{9}$/.test(normId(v)) ? normId(v) : '';
      if (!id) { console.error(`${v}: not a login and not a 10-digit mobile number. Run: node admin.mjs list`); bad++; continue; }
      const x = e ? e[1] : {}, who = [x.sid, x.name, x.label ? '(' + x.label + ')' : ''].filter(Boolean).join(' ') || id.slice(0, 2) + '******' + id.slice(-2) + ' (no login yet)';
      if (cmd === 'unblock') {
        if (!store.kvGet('blocked', id)) { console.log(`${who}: was not blocked, nothing changed`); continue; }
        store.kvDel('blocked', id); ch++;
        if (Array.isArray(au)) au.unshift({ who: 'Server command', a: 'Login unblocked', e: x.sid || id, o: 'Blocked', n: off.has(id) ? 'Inactive' : 'Active', t });
        console.log(`UNBLOCKED: ${who}${off.has(id) ? '. The login stays Inactive until Admin switches it on' : ''}`); continue;
      }
      if (x.role === 'admin') { console.error(`${who}: an Admin login cannot be blocked. Nothing changed for it`); bad++; continue; }
      const was = store.kvGet('blocked', id) ? 'Blocked' : off.has(id) ? 'Inactive' : 'Active';
      store.kvSet('blocked', id, { at: now.toISOString(), sid: x.sid || '', name: x.name || '' }); if (e) off.add(id); ch++;
      let n = 0; for (const [k, s] of store.kvAll('sess')) if (s && s.uid === id) { store.kvDel('sess', k); n++; }
      if (Array.isArray(au) && was !== 'Blocked') au.unshift({ who: 'Server command', a: 'Login blocked', e: x.sid || id, o: was, n: 'Blocked', t });
      console.log(`BLOCKED: ${who}${was === 'Blocked' ? ' (was already blocked)' : ''}; ${n} open session(s) closed`);
    }
    if (ch) { const w = { staffOff: JSON.stringify([...off]) }; if (Array.isArray(au)) w.audit = JSON.stringify(au); store.write(w); }
    if (bad) process.exit(1);
    return;
  }
  if (cmd === 'clear-demo') {
    const r = removeDemoData(store, DATA_DIR, path.join(ROOT, 'lib', 'demo-data.json'));
    store.kvSet('meta', 'demoRemoved', { at: new Date().toISOString(), n: r.n, file: r.file ? path.basename(r.file) : '', keys: r.keys });
    console.log(r.n ? `removed ${r.n} sample records; a copy is in ${r.file}` : 'no sample data found');
    return;
  }
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).map(l => l.slice(3)).join('\n'));
  process.exit(cmd ? 2 : 0);
}
main().then(() => { store.close(); }).catch(e => { console.error(e.message); process.exit(1); });
