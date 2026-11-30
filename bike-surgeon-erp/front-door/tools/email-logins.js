// Email logins (Sam, 30 Nov 21:25 IST): every staff member also signs in with an email, <name>@gmail.com (sadam@gmail.com,
// ramzan@gmail.com, misbah@gmail.com, rihan@gmail.com ...), and starts with the password <name>@1234 (the same word as the
// email). They change it after signing in (menu > Change my password). The email goes on the person's own login (the one
// with their mobile number, made by name-logins.js), so the mobile number keeps working with the same password. An older
// login that has that email (ganesh@gmail.com "Ganesh" ...) gives it up, and is switched off when nothing else signs in to it
// (the person has their own login). Running it again keeps everyone's password (a login that has its email is not changed).
// Before any change the front door's database is copied to --backup (bash /root/bs-erp-update.sh undo puts it back).
//
//   node --env-file=.env tools/email-logins.js --set --backup DIR --out FILE    (gives everyone their email login)
//   node --env-file=.env tools/email-logins.js --list [--out FILE]             (every login: name, email, mobile, password
//                                                                                when it is still a known one, PIN, panels)
// --out: /root/bikesurgeon-staff-logins.txt (root only). The list reads the passwords given there; nothing is stored anywhere
// else, and a password a person changed is never known (the database keeps only a scrypt hash).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { ALL, PORTALS } = require('../server/portals');
const gate = require('../server/index');

const args = process.argv.slice(2);
const arg = k => { const i = args.indexOf(k); return i >= 0 ? String(args[i + 1] || '') : ''; };
const say = s => process.stdout.write(s + '\n');
const stop = s => { say(s); process.exit(1); };
const env = k => String(process.env[k] || '').trim();
const show = p => (p ? String(p).replace(/(\d{5})(\d{5})/, '$1 $2') : '');
const plain = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z]+/g, ' ').trim();
const ist = (t = Date.now()) => { const d = new Date(new Date(t).getTime() + 5.5 * 36e5), p = n => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[d.getUTCMonth()]} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`; };

// The email word of each person: Sam's own spellings (sadam, misbah), the two Yaseens by their full name, Samiulla is
// Sameer; everyone else by the first name. A person added later gets the word of their key.
const WORD = { saddam: 'sadam', ramzan: 'ramzan', sajiya: 'sajiya', ganesh: 'ganesh', nagaraj: 'nagaraj', sultan: 'sultan', misba: 'misbah',
  sharath: 'sharath', syed: 'syed', yaseenraza: 'yaseenraza', prasad: 'prasad', saniya: 'saniya', shoukat: 'shoukat', radhika: 'radhika',
  manjula: 'manjula', taslim: 'taslim', yaseenkhatib: 'yaseenkhatib', nazneen: 'nazneen', samiulla: 'sameer', rihan: 'rihan', mehek: 'mehek' };
const wordOf = key => WORD[key] || String(key).toLowerCase().replace(/[^a-z0-9]/g, '');
const emailOf = key => `${wordOf(key)}@gmail.com`;
const startPass = key => `${wordOf(key)}@1234`;
const passOk = (p, stored) => { const [, salt, h] = String(stored).split('$'); if (!salt || !h) return false;
  try { return crypto.timingSafeEqual(crypto.scryptSync(String(p), salt, 32), Buffer.from(h, 'hex')); } catch { return false; } };

// the front door's database belongs to the panel site's user: opened as that user, so its -wal and -shm files stay theirs
function asOwner(file, fn) {
  if (typeof process.geteuid !== 'function' || process.geteuid() !== 0) return fn();
  const st = fs.statSync(file); if (st.uid === 0) return fn();
  process.setegid(st.gid); process.seteuid(st.uid);
  try { return fn(); } finally { process.seteuid(0); process.setegid(0); }
}
function asRoot(fn) {
  if (typeof process.geteuid !== 'function' || process.getuid() !== 0 || process.geteuid() === 0) return fn();
  const u = process.geteuid(), g = process.getegid();
  process.seteuid(0); process.setegid(0);
  try { return fn(); } finally { process.setegid(g); process.seteuid(u); }
}

const frontFile = path.resolve(arg('--front') || env('DB_FILE') || path.join(process.cwd(), 'data', 'front.db'));
if (!env('GATE_KEY')) stop('GATE_KEY is not in .env: run it from the front-door folder with --env-file=.env. Nothing changed.');
if (!fs.existsSync(frontFile)) stop(`The front door database was not found (${frontFile}). Nothing changed.`);
const out = arg('--out');

// ---------------- the passwords given before (the --out file: blocks of Name / Email / Mobile / Password lines) ----------
function givenPasswords() {
  const byId = new Map();   // email or 10-digit mobile -> the newest password given for it
  let text = '';
  try { text = asRoot(() => fs.readFileSync(out, 'utf8')); } catch { return byId; }
  for (const block of text.split(/\n\s*\n/)) {
    const pass = (block.match(/^\s*Password:\s+(\S+)/m) || [])[1];
    if (!pass || /^as$/i.test(pass)) continue;   // "Password: as before"
    const mail = (block.match(/^\s*Email:\s+(\S+@\S+)/m) || [])[1];
    const mobile = String((block.match(/^\s*Mobile:\s+([\d ]+)/m) || [])[1] || '').replace(/\D/g, '');
    if (mail) byId.set(mail.toLowerCase(), pass);
    if (mobile.length === 10) byId.set(mobile, pass);
  }
  return byId;
}
const panelNames = (D, id) => {
  const rows = D.prepare('SELECT portal FROM panels WHERE login_id = ? ORDER BY pos').all(id).map(r => r.portal);
  const shown = rows.filter(k => PORTALS[k]).map(k => ALL[k].name);
  return shown.join(', ') || (rows.length ? 'only panels out of the menu' : '-');
};
function pinOf(D, l) {   // the person's own PIN, from one of their panels (name-wise logins only)
  if (!l.person || !l.phone) return '';
  for (const row of D.prepare('SELECT phone, pin FROM panels WHERE login_id = ?').all(l.id)) {
    try { if (row.phone === l.phone) return gate.unseal(row.pin); } catch { /* sealed with another key */ }
  }
  return '';
}

// ---------------- --list: every login ------------------------------------------------------------------------------------
if (args.includes('--list')) {
  const D = asOwner(frontFile, () => { const d = new DatabaseSync(frontFile, { readOnly: true }); d.exec('PRAGMA busy_timeout = 5000'); return d; });
  const cols = D.prepare('PRAGMA table_info(logins)').all().map(c => c.name);
  const given = givenPasswords();
  const all = D.prepare('SELECT * FROM logins ORDER BY active DESC, owner DESC, id').all();
  const on = all.filter(l => l.active), off = all.filter(l => !l.active);
  say(`Every login of https://panel.bikesurgeon.online, ${ist()} IST: ${on.length} on, ${off.length} off.`);
  say('PRIVATE: passwords below. Never send a photo or screenshot of this in any chat.');
  say('');
  for (const l of on) {
    const tries = [cols.includes('person') && l.person ? startPass(l.person) : '', l.email ? given.get(l.email) : '', l.phone ? given.get(l.phone) : '']
      .filter((p, i, a) => p && a.indexOf(p) === i);
    const pass = tries.find(p => passOk(p, l.pass));
    const pin = pinOf(D, l);
    say(`${l.name}${l.owner ? '  (owner)' : l.person ? '' : '  (older login)'}`);
    if (l.email) say(`  Email:     ${l.email}`);
    if (l.phone) say(`  Mobile:    ${show(l.phone)}`);
    say(`  Password:  ${pass || 'changed by them, or set in Logins (not known here)'}`);
    if (pin) say(`  PIN:       ${pin}   (only when a screen asks for the PIN)`);
    say(`  Opens:     ${panelNames(D, l.id)}`);
    say('');
  }
  if (off.length) say(`Switched off (cannot sign in): ${off.map(l => l.email || show(l.phone) || l.name).join(', ')}`);
  say('Sign in on https://panel.bikesurgeon.online with the email or the mobile number and the password.');
  D.close();
  process.exit(0);
}

// ---------------- --set: an email login for everyone who has their own login ------------------------------------------
if (!args.includes('--set')) stop('Give --set or --list. Nothing changed.');
const backupDir = arg('--backup');
const DRY = args.includes('--dry');
if (!DRY && (!backupDir || !out)) stop('Give --backup DIR and --out FILE. Nothing changed.');

// the backup: the front door database copied whole (VACUUM INTO) + manifest.json, as name-logins.js makes it, so that
// "bash /root/bs-erp-update.sh undo" (name-logins.js --undo DIR) puts the logins back
function backup(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.chmodSync(dir, 0o700);
  const tmp = path.join(path.dirname(frontFile), `.emails-backup-${process.pid}.db`);
  fs.rmSync(tmp, { force: true });
  asOwner(frontFile, () => { const B = new DatabaseSync(frontFile, { readOnly: true }); try { B.exec('PRAGMA busy_timeout = 8000'); B.prepare('VACUUM INTO ?').run(tmp); } finally { B.close(); } });
  const to = path.join(dir, 'front.db');
  try { fs.renameSync(tmp, to); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.copyFileSync(tmp, to); fs.rmSync(tmp, { force: true }); }
  if (process.geteuid && process.geteuid() === 0) fs.chownSync(to, 0, 0);
  fs.chmodSync(to, 0o600);
  const C = new DatabaseSync(to, { readOnly: true });
  try { if (!C.prepare('SELECT count(*) n FROM logins').get().n) throw new Error('the copy has no logins'); } finally { C.close(); }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ at: new Date().toISOString(), files: { front: frontFile }, by: 'email-logins' }, null, 1), { mode: 0o600 });
}

const D = asOwner(frontFile, () => { const d = DRY ? new DatabaseSync(frontFile, { readOnly: true }) : gate.open(frontFile); d.exec('PRAGMA busy_timeout = 8000'); return d; });
if (!D.prepare('PRAGMA table_info(logins)').all().some(c => c.name === 'person')) stop('The front door has no name-wise logins yet: run  bash /root/bs-erp-update.sh names  first. Nothing changed.');
const people = D.prepare('SELECT * FROM logins WHERE person IS NOT NULL ORDER BY owner DESC, id').all();
if (!people.length) stop('Nobody has their own login yet: run  bash /root/bs-erp-update.sh names  first. Nothing changed.');

const made = [], kept = [], moved = [], problems = [];
const audit = what => D.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'email-logins', what);
function plan() {
  for (const l of people) {
    const email = emailOf(l.person);
    if (l.email === email) { kept.push(l); continue; }   // a second run: this email and its password stay
    const other = D.prepare('SELECT * FROM logins WHERE email = ? AND id <> ?').get(email, l.id);
    if (other) {
      const first = plain(l.name).split(' ')[0];
      const same = !other.person && (plain(other.name).split(' ').includes(first) || plain(other.name).replace(/ /g, '').includes(wordOf(l.person)));
      if (!same) { problems.push(`${l.name}: ${email} is already the login of "${other.name}". Change that one in Logins, then run this again.`); continue; }
      moved.push({ other, email, to: l });
    }
    if (l.email && l.email !== email) moved.push({ other: null, email: l.email, to: l });   // their own login had another email: replaced
    made.push({ l, email, pass: startPass(l.person) });
  }
}
plan();
if (!DRY) {
  backup(backupDir);
  asOwner(frontFile, () => {
    D.exec('BEGIN IMMEDIATE');
    try {
      for (const m of moved.filter(x => x.other)) {
        const o = m.other;
        D.prepare('UPDATE logins SET email = NULL, active = CASE WHEN phone IS NULL THEN 0 ELSE active END WHERE id = ?').run(o.id);
        if (!o.phone) D.prepare('DELETE FROM sessions WHERE login_id = ?').run(o.id);
        audit(`Email ${m.email} moved from the older login "${o.name}" to ${m.to.name}${o.phone ? '' : ' (older login switched off)'}`);
      }
      for (const x of made) {
        D.prepare('UPDATE logins SET email = ?, pass = ?, active = 1 WHERE id = ?').run(x.email, gate.hashPass(x.pass), x.l.id);
        audit(`Email login ${x.email} for ${x.l.name}, starting password given`);
      }
      // the passwords file first, so no password is ever lost (then the change is kept)
      const block = made.map(x => [
        x.l.name,
        '  Open:      https://panel.bikesurgeon.online',
        `  Email:     ${x.email}`,
        x.l.phone ? `  Mobile:    ${show(x.l.phone)}` : '',
        `  Password:  ${x.pass}   (the same for the email and the mobile number; after signing in: menu > Change my password)`,
      ].filter(Boolean).join('\n')).join('\n\n');
      const head = `Bike Surgeon panel: email logins · ${ist()} IST · backup ${path.basename(backupDir)} · KEEP THIS FILE PRIVATE, send each person only their own part\n\n`;
      asRoot(() => { const fd = fs.openSync(out, 'a', 0o600); fs.writeSync(fd, head + (block || 'No new email logins this time (everyone has theirs).') + '\n\n'); fs.closeSync(fd); fs.chmodSync(out, 0o600); });
      D.exec('COMMIT');
    } catch (e) { try { D.exec('ROLLBACK'); } catch { /* not started */ } say(`FAILED   ${e.message}. Nothing changed.`); process.exit(3); }
  });
}
D.close();

say(`${DRY ? 'DRY RUN (nothing changed)' : 'Email logins'}: ${people.length} people with their own login`);
for (const x of made) say(`OK       ${x.l.name.padEnd(22)} ${x.email.padEnd(26)} password ${x.pass}`);
for (const l of kept) say(`KEPT     ${l.name.padEnd(22)} ${l.email.padEnd(26)} (has it already; their password stays)`);
for (const m of moved.filter(x => x.other)) say(`MOVED    ${m.email}: it was the older login "${m.other.name}"${m.other.phone ? '' : ', now off'} (${m.to.name} signs in with it now)`);
for (const m of moved.filter(x => !x.other)) say(`CHANGED  ${m.to.name}: email ${m.email} is now ${emailOf(m.to.person)}`);
for (const s of problems) say(`FAILED   ${s}`);
if (made.length && !DRY) say('The mobile number works too, with the same password. Everyone: menu > Change my password after signing in.');
say(problems.length ? `${problems.length} problem(s): see the FAILED lines.` : 'All email logins are ready. See every login any time:  bash /root/bs-erp-update.sh logins');
process.exitCode = problems.length ? 2 : 0;
