// Email logins (Sam, 30 Nov 21:25 IST): every staff member also signs in with an email, <name>@gmail.com (sadam@gmail.com,
// ramzan@gmail.com, misbah@gmail.com, rihan@gmail.com ...), and starts with the password <name>@1234 (the same word as the
// email). They change it after signing in (menu > Change my password). The email goes on the person's own login (the one
// with their mobile number, made by name-logins.js), so the mobile number keeps working with the same password. An older
// login that has that email (ganesh@gmail.com "Ganesh" ...) gives it up, and is switched off when nothing else signs in to it
// (the person has their own login). Running it again keeps everyone's password (a login that has its email is not changed).
// Before any change the front door's database is copied to --backup (bash /root/bs-erp-update.sh undo puts it back).
// Every other login that can sign in gets the same kind of password too (Sam, 30 Nov 21:51 IST: "everyone the same, the
// name @1234"): the shared and older logins (Counter 1 -> counter1@1234, the first owner login "Saddam" -> sadam@1234), and
// <name>@gmail.com when it has no email. Each login gets its start password once (also when its person had changed the
// password before): a password changed after that (by the person, or by the owner in Logins) is never put back. An email an older login had that is a person's own (rihan@gmail.com
// on "Counter 2") goes to that person; the older login gets one of its own name.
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
// any login's word: a person's own word, else its name's: a person's word when the name is a person's (Saddam -> sadam),
// else the letters and numbers of the name (Counter 1 -> counter1)
const nameWord = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9]+/g, '');
const loginWord = l => {
  if (l.person) return wordOf(l.person);
  const full = nameWord(l.name), first = nameWord(String(l.name || '').replace(/\(.*?\)/g, ' ').trim().split(/\s+/)[0]);
  return WORD[full] || WORD[first] || full || `login${l.id}`;
};
const passOk = (p, stored) => { const [, salt, h] = String(stored).split('$'); if (!salt || !h) return false;
  try { return crypto.timingSafeEqual(crypto.scryptSync(String(p), salt, 32), Buffer.from(h, 'hex')); } catch { return false; } };
// the last time the person changed their own password (menu > Change my password), from the front door's audit
const ownChange = (D, l) => {
  const ids = [l.email, show(l.phone)].filter(Boolean);
  if (!ids.length) return '';
  const r = D.prepare(`SELECT max(at) at FROM audit WHERE what = 'changed own password' AND who IN (${ids.map(() => '?').join(',')})`).get(...ids);
  return (r && r.at) || '';
};
// an older login that got its start password here before (then a different password now = changed after that), unless an
// undo took that run back (name-logins.js writes "Undo: logins put back as on <time of its backup>")
const startGiven = (D, l) => !!D.prepare(`SELECT 1 FROM audit g WHERE g.who = 'email-logins' AND g.what LIKE ? AND NOT EXISTS (SELECT 1 FROM audit u
  WHERE u.who = 'name-logins' AND u.what LIKE 'Undo: logins put back as on %' AND u.at > g.at AND substr(u.what, 29) <= g.at)`).get(`Start password given to login #${l.id} (%`);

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
  const given = givenPasswords();
  const all = D.prepare('SELECT * FROM logins ORDER BY active DESC, owner DESC, id').all();
  const on = all.filter(l => l.active), off = all.filter(l => !l.active);
  say(`Every login of https://panel.bikesurgeon.online, ${ist()} IST: ${on.length} on, ${off.length} off.`);
  say('PRIVATE: passwords below. Never send a photo or screenshot of this in any chat.');
  say('');
  for (const l of on) {
    const tries = [`${loginWord(l)}@1234`, l.email ? given.get(l.email) : '', l.phone ? given.get(l.phone) : '']
      .filter((p, i, a) => p && a.indexOf(p) === i);
    const pass = tries.find(p => passOk(p, l.pass));
    const own = pass ? '' : ownChange(D, l);
    const gave = !pass && !own && (l.person ? l.email === emailOf(l.person) : startGiven(D, l));
    const pin = pinOf(D, l);
    const of = l.person ? null : all.find(p => p.person && p.active && wordOf(p.person) === loginWord(l));
    const tag = l.person ? (l.owner ? 'owner' : '') : `${l.owner ? 'owner, ' : ''}${of ? `older login of ${of.name}` : 'shared login'}`;
    say(`${l.name}${tag ? `  (${tag})` : ''}`);
    if (l.email) say(`  Email:     ${l.email}`);
    if (l.phone) say(`  Mobile:    ${show(l.phone)}`);
    say(`  Password:  ${pass || (own ? `their own (they changed it on ${ist(own)} IST; only they know it, the owner can set a new one in Logins)`
      : gave ? 'a new one set in Logins after the start password (not known here)' : 'not given yet: run  bash /root/bs-erp-update.sh emails')}`);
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

const everyone = D.prepare('SELECT * FROM logins ORDER BY owner DESC, id').all();
const made = [], kept = [], moved = [], problems = [], shared = [], sharedKept = [];
const audit = what => D.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'email-logins', what);
const emailNow = new Map(everyone.map(l => [l.id, l.email || null]));   // the emails as they will be after this run
function plan() {
  // 1. everyone with their own login: <word>@gmail.com and the password <word>@1234 (once: a login that has its email stays)
  for (const l of people) {
    const email = emailOf(l.person);
    if (l.email === email) { kept.push(l); continue; }   // a second run: this email and its password stay
    const other = everyone.find(o => o.id !== l.id && o.email === email);
    if (other) {
      if (other.person) { problems.push(`${l.name}: ${email} is already the login of ${other.name}. Change that one in Logins, then run this again.`); continue; }
      const first = plain(l.name).split(' ')[0];
      const same = plain(other.name).split(' ').includes(first) || plain(other.name).replace(/ /g, '').includes(wordOf(l.person)) || loginWord(other) === wordOf(l.person);
      moved.push({ other, email, to: l, same });   // same: the person's older login; else a shared one, which gets its own email below
      emailNow.set(other.id, null);
    }
    if (l.email && l.email !== email) moved.push({ other: null, email: l.email, to: l });   // their own login had another email: replaced
    made.push({ l, email, pass: startPass(l.person) });
    emailNow.set(l.id, email);
  }
  // 2. every other login that can sign in (shared and older ones, the first owner login): <name>@1234 once, and
  //    <name>@gmail.com when it has no email
  const off = new Set(moved.filter(m => m.other && m.same && !m.other.phone).map(m => m.other.id));
  const used = () => new Set([...emailNow.values()].filter(Boolean));
  for (const l of everyone) {
    if (l.person || !l.active || off.has(l.id)) continue;
    const word = loginWord(l), pass = `${word}@1234`;
    let email = emailNow.get(l.id), newEmail = null;
    if (!email && !used().has(`${word}@gmail.com`)) { newEmail = email = `${word}@gmail.com`; emailNow.set(l.id, newEmail); }
    if (passOk(pass, l.pass)) { sharedKept.push({ l, email, newEmail, why: 'has it already' }); continue; }
    if (startGiven(D, l)) { sharedKept.push({ l, email, newEmail, why: `changed after its start password${ownChange(D, l) ? ' by the person' : ' in Logins'}, so it stays` }); continue; }
    if (!email && !l.phone) { problems.push(`${l.name}: no email or mobile number to sign in with (${word}@gmail.com is another login's). Give it one in Logins.`); continue; }
    shared.push({ l, email, newEmail, pass });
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
        if (m.same) {
          D.prepare('UPDATE logins SET email = NULL, active = CASE WHEN phone IS NULL THEN 0 ELSE active END WHERE id = ?').run(o.id);
          if (!o.phone) D.prepare('DELETE FROM sessions WHERE login_id = ?').run(o.id);
          audit(`Email ${m.email} moved from the older login "${o.name}" to ${m.to.name}${o.phone ? '' : ' (older login switched off)'}`);
        } else {
          D.prepare('UPDATE logins SET email = NULL WHERE id = ?').run(o.id);
          audit(`Email ${m.email} moved from the login "${o.name}" to ${m.to.name} ("${o.name}" gets an email of its own name)`);
        }
      }
      for (const x of made) {
        D.prepare('UPDATE logins SET email = ?, pass = ?, active = 1 WHERE id = ?').run(x.email, gate.hashPass(x.pass), x.l.id);
        audit(`Email login ${x.email} for ${x.l.name}, starting password given`);
      }
      for (const x of shared) {
        D.prepare('UPDATE logins SET pass = ? WHERE id = ?').run(gate.hashPass(x.pass), x.l.id);
        if (x.newEmail) D.prepare('UPDATE logins SET email = ? WHERE id = ?').run(x.newEmail, x.l.id);
        audit(`Start password given to login #${x.l.id} (${x.l.name})${x.newEmail ? `, email ${x.newEmail}` : ''}`);
      }
      for (const x of sharedKept.filter(k => k.newEmail)) {
        D.prepare('UPDATE logins SET email = ? WHERE id = ?').run(x.newEmail, x.l.id);
        audit(`Email ${x.newEmail} for the login #${x.l.id} (${x.l.name})`);
      }
      // the passwords file first, so no password is ever lost (then the change is kept)
      const part = (l, email, pass) => [
        l.name,
        '  Open:      https://panel.bikesurgeon.online',
        email ? `  Email:     ${email}` : '',
        l.phone ? `  Mobile:    ${show(l.phone)}` : '',
        pass ? `  Password:  ${pass}   (${email && l.phone ? 'the same for the email and the mobile number; ' : ''}after signing in: menu > Change my password)` : '  Password:  as before',
      ].filter(Boolean).join('\n');
      const block = [...made.map(x => part(x.l, x.email, x.pass)), ...shared.map(x => part(x.l, x.email, x.pass)),
        ...sharedKept.filter(k => k.newEmail).map(x => part(x.l, x.email, ''))].join('\n\n');
      const head = `Bike Surgeon panel: email logins · ${ist()} IST · backup ${path.basename(backupDir)} · KEEP THIS FILE PRIVATE, send each person only their own part\n\n`;
      asRoot(() => { const fd = fs.openSync(out, 'a', 0o600); fs.writeSync(fd, head + (block || 'Nothing new this time (every login has its email and password).') + '\n\n'); fs.closeSync(fd); fs.chmodSync(out, 0o600); });
      D.exec('COMMIT');
    } catch (e) { try { D.exec('ROLLBACK'); } catch { /* not started */ } say(`FAILED   ${e.message}. Nothing changed.`); process.exit(3); }
  });
}
D.close();

const idText = (email, l) => (email || show(l.phone) || '').padEnd(26);
say(`${DRY ? 'DRY RUN (nothing changed)' : 'Email logins'}: ${people.length} people with their own login, ${shared.length + sharedKept.length} shared or older login(s)`);
for (const x of made) say(`OK       ${x.l.name.padEnd(22)} ${x.email.padEnd(26)} password ${x.pass}`);
for (const x of shared) say(`OK       ${x.l.name.padEnd(22)} ${idText(x.email, x.l)} password ${x.pass}`);
for (const l of kept) say(`KEPT     ${l.name.padEnd(22)} ${l.email.padEnd(26)} (has it already; their password stays)`);
for (const x of sharedKept) say(`KEPT     ${x.l.name.padEnd(22)} ${idText(x.email, x.l)} (${x.why}${x.newEmail ? '; new email' : ''})`);
for (const m of moved.filter(x => x.other)) say(`MOVED    ${m.email}: it was the login "${m.other.name}"${m.same ? (m.other.phone ? '' : ', now off') : ', which gets its own email'} (${m.to.name} signs in with it now)`);
for (const m of moved.filter(x => !x.other)) say(`CHANGED  ${m.to.name}: email ${m.email} is now ${emailOf(m.to.person)}`);
for (const s of problems) say(`FAILED   ${s}`);
if ((made.length || shared.length) && !DRY) say('The mobile number works too, with the same password. Everyone: menu > Change my password after signing in.');
say(problems.length ? `${problems.length} problem(s): see the FAILED lines.` : 'Every login is ready. See them all any time:  bash /root/bs-erp-update.sh logins');
process.exitCode = problems.length ? 2 : 0;
