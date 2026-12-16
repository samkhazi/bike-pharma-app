// Front door of panel.bikesurgeon.online (Sam, 29 Oct): ONE link and ONE sign-in (email + password) for every panel.
// The login decides the panel: Misba lands in the Cashier, Sultan on the Service floor, the owner in the Admin panel and
// can switch to any other. Every panel keeps running as its own app on an inside port (portals.js); the front door signs
// in to it with the person's phone + PIN of that panel (kept encrypted here) and passes each request through, so the
// browser only ever holds the front door's own cookie. Plain Node 22, no npm packages.
// Name-wise logins (Sam, 26 Nov): a login can be a mobile number instead of an email (tools/name-logins.js makes one
// for every staff member, with their own name, number and the panels of their role).
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { PORTALS, OWNER_AS, KEYS } = require('./portals');
const shoplink = require('./shoplink');
const vehicles = require('./vehicles');   // Vehicle number page (VR Garage, the billing's job cards): vehicles.js
const catalogue = require('./catalogue');   // Catalogue page: Bike Pharma's Find Part with Bike Surgeon's stock (catalogue.js)
const vparts = require('./vparts');   // the Service floor's part push: the parts of a job card's vehicle (vparts.js)
const findpart = require('./findpart');   // Find Part, Bike Surgeon's own page: sections, diagrams, parts with our stock (findpart.js)
const attendance = require('./attendance');   // the attendance app on /attendance (no ERP sign-in; it has its own): attendance.js
const appdb = require('./appdb');   // the customer app's database for the owners, like phpMyAdmin (Sam 2 Dec 20:22 IST): appdb.js
const partbot = require('./partbot');   // Find Part in the website's chatbot + Website enquiries (Sam 2 Dec 22:22 IST): partbot.js
const mechob = require('./mechob');   // Mechanic onboarding from the Bike Pharma app (Sam 4 Dec 18:52 IST): mechob.js
const speed = require('./speed');   // packed answers, own fonts, every file kept by version (Sam 11 Dec 10:59 AM IST): speed.js

const COOKIE = 'bs_gate';
const DAYS = 14;
const PUB = path.join(__dirname, '..', 'public');
const env = k => String(process.env[k] || '').trim();
const now = () => new Date().toISOString();
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const err = (status, msg) => Object.assign(new Error(msg), { status });

// ---------------- database --------------------------------------------------------------------------------------------
let db;
function open(file = env('DB_FILE') || path.join(__dirname, '..', 'data', 'front.db')) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS logins (${LOGIN_COLS});
    CREATE TABLE IF NOT EXISTS panels (login_id INTEGER NOT NULL, portal TEXT NOT NULL, phone TEXT NOT NULL, pin TEXT NOT NULL, pos INTEGER NOT NULL,
      PRIMARY KEY (login_id, portal));
    CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, login_id INTEGER NOT NULL, portal TEXT NOT NULL, cookies TEXT NOT NULL DEFAULT '{}',
      expires TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, at TEXT NOT NULL, who TEXT, what TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS app_keys (key TEXT PRIMARY KEY, login_id INTEGER NOT NULL, origin TEXT NOT NULL, made TEXT NOT NULL, used TEXT,
      expires TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS people (portal TEXT NOT NULL, phone TEXT NOT NULL, name TEXT NOT NULL, sample TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (portal, phone));`);
  migrate(); addCols(); sultanToolsOff(); findPartOn(); fpJobCardOnly(); menus8Dec(); prasadNoInventory(); advisorsFindPart();
  vehicles.init(db); vparts.init(db); findpart.init(db); partbot.init(db);
  return db;
}
// people: the real staff inside each panel (name, their own number), written by tools/name-logins.js; sample = the demo
// person of the zip they replaced in that panel (that demo phone no longer signs in there).

// A login is an email or a 10-digit mobile number (or both). Older databases (email only) get the new columns once.
const LOGIN_COLS = `id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE, pass TEXT NOT NULL,
      owner INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, person TEXT UNIQUE, tools TEXT`;
function migrate() {
  const cols = db.prepare('PRAGMA table_info(logins)').all();
  const mail = cols.find(c => c.name === 'email');
  if (cols.some(c => c.name === 'phone') && cols.some(c => c.name === 'person') && mail && !mail.notnull) return;
  const keep = ['id', 'name', 'email', 'phone', 'pass', 'owner', 'active', 'created_at', 'person', 'tools'].filter(c => cols.some(x => x.name === c)).join(', ');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`CREATE TABLE logins_new (${LOGIN_COLS});
      INSERT INTO logins_new (${keep}) SELECT ${keep} FROM logins;
      DROP TABLE logins;
      ALTER TABLE logins_new RENAME TO logins;`);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}
// 30 Nov (Sam): logins.tools = which of the front door's own pages a login has in its menu: NULL = both (as before; the
// name-wise logins set it), '' = none, else 'gaadi' (Vehicle number) and/or 'cat' (Catalogue); owners always have both.
// people.label = the heading of that person's panel in the menu when it is not the whole panel ("Bills", "Reports").
function addCols() {
  const has = (t, c) => db.prepare(`PRAGMA table_info(${t})`).all().some(x => x.name === c);
  if (!has('logins', 'tools')) db.exec('ALTER TABLE logins ADD COLUMN tools TEXT');
  if (!has('people', 'label')) db.exec("ALTER TABLE people ADD COLUMN label TEXT NOT NULL DEFAULT ''");
  if (!has('sessions', 'app_key')) db.exec('ALTER TABLE sessions ADD COLUMN app_key TEXT');   // the customer app's key that made it (below)
}
// Sam 1 Dec: Sultan (service manager) has no Vehicle number and no Catalogue page: his own login and an older login that opens
// only his panels. Once: a tick the owner gives him again later in Logins stays.
const SULTAN_OFF = 'Sam 1 Dec: no Vehicle number and no Catalogue for Sultan';
function sultanToolsOff() {
  if (db.prepare('SELECT 1 FROM audit WHERE what = ?').get(SULTAN_OFF)) return;
  const ids = new Set(db.prepare("SELECT id FROM logins WHERE person = 'sultan' AND owner = 0").all().map(r => r.id));
  for (const l of db.prepare('SELECT id FROM logins WHERE person IS NULL AND owner = 0').all()) {
    const who = db.prepare('SELECT pe.name FROM panels p LEFT JOIN people pe ON pe.portal = p.portal AND pe.phone = p.phone WHERE p.login_id = ?').all(l.id);
    if (who.length && who.every(w => /sultan/i.test(w.name || ''))) ids.add(l.id);
  }
  for (const id of ids) db.prepare("UPDATE logins SET tools = '' WHERE id = ?").run(id);
  db.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'update', SULTAN_OFF);
}
// Sam 1 Dec 21:26 IST: "जिनका पोर्टल काउंटर में आता है, उनमें फाइंड पार्ट ... इंक्लूडिंग गणेश के अंदर और ओनर के अंदर भी": Find Part
// (the Catalogue page, Bike Pharma's Find Part) in every counter login (the counter staff of the 4 counters, Saniya, Misba's
// bill desk and the shared Counter logins), Ganesh, and for the part push (Prasad, Sameer); the owners always have it. Once: a
// tick the owner takes off later in Logins stays off.
const FIND_PART_ON = 'Sam 1 Dec: Find Part for the counters, Ganesh, Prasad and Sameer';
const FIND_PART_PEOPLE = ['ganesh', 'nagaraj', 'saniya', 'shoukat', 'radhika', 'manjula', 'taslim', 'yaseenkhatib', 'nazneen', 'raghu', 'anand', 'misba', 'prasad', 'samiulla'];
function findPartOn() {
  if (db.prepare('SELECT 1 FROM audit WHERE what = ?').get(FIND_PART_ON)) return;
  for (const l of db.prepare('SELECT id, person, name, tools FROM logins WHERE owner = 0').all()) {
    const counter = l.person ? FIND_PART_PEOPLE.includes(l.person) : /^counter\s*\d/i.test(String(l.name || '').trim());
    if (!counter || l.tools == null) continue;   // NULL = every page already
    const has = String(l.tools).split(',').filter(k => TOOL_KEYS.includes(k));
    if (!has.includes('cat')) db.prepare('UPDATE logins SET tools = ? WHERE id = ?').run(TOOL_KEYS.filter(k => k === 'cat' || has.includes(k)).join(','), l.id);
  }
  db.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'update', FIND_PART_ON);
}
// Sam 1 Dec 23:18 IST: "समीर के पोर्टल में आप फाइंड पार्ट वाला क्यों दिखा रहे हो? ऊपर टॉप में ... वो नहीं दिखाना है ... खाली मैकेनिक
// के अंदर जब व्हीकल ... पार्ट पुश करता है, वहाँ पे ही खाली कैटलॉग ओपन होगा": Prasad (the parts login) and Sameer (Samiulla, the
// mechanic manager) have no Find Part in the menu; theirs opens inside a job card's part push. Once: a tick the owner gives back
// later in Logins stays.
const FP_JC_ONLY = 'Sam 1 Dec 23:18 IST: Find Part only in the part push for Prasad and Sameer';
function fpJobCardOnly() {
  if (db.prepare('SELECT 1 FROM audit WHERE what = ?').get(FP_JC_ONLY)) return;
  for (const l of db.prepare("SELECT id, tools FROM logins WHERE owner = 0 AND person IN ('prasad', 'samiulla')").all()) {
    const has = l.tools == null ? ['gaadi', 'cat'] : String(l.tools).split(',').filter(k => TOOL_KEYS.includes(k));
    db.prepare('UPDATE logins SET tools = ? WHERE id = ?').run(has.filter(k => k !== 'cat').join(','), l.id);
  }
  db.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'update', FP_JC_ONLY);
}
// Sam 8 Dec 9:33 IST (the sidebar, login by login): no Vehicle number page in any staff login, only the owners keep it (a vehicle
// number is still looked up inside Find Part); no Find Part for Sajiya and Misba; Website enquiries, which came with Find Part,
// is now its own tick ('enq') and stays with every login that had Find Part. Once: ticks the owner changes later in Logins stay.
const MENUS_8DEC = 'Sam 8 Dec: no Vehicle number for staff, no Find Part for Sajiya and Misba, Website enquiries its own tick';
function menus8Dec() {
  if (db.prepare('SELECT 1 FROM audit WHERE what = ?').get(MENUS_8DEC)) return;
  for (const l of db.prepare('SELECT id, person, tools FROM logins WHERE owner = 0').all()) {
    const was = l.tools == null ? ['gaadi', 'cat'] : String(l.tools).split(',').filter(k => TOOL_KEYS.includes(k));
    const has = new Set(was.filter(k => k !== 'gaadi'));
    if (was.includes('cat')) has.add('enq');
    if (['sajiya', 'misba'].includes(l.person)) { has.delete('cat'); has.add('enq'); }   // only Website enquiries at the top
    db.prepare('UPDATE logins SET tools = ? WHERE id = ?').run(TOOL_KEYS.filter(k => has.has(k)).join(','), l.id);
  }
  db.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'update', MENUS_8DEC);
}
// Sam 8 Dec 9:33 IST: "इन्वेंट्री नहीं दिखना है प्रसाद को": Prasad's login has no Inventory panel any more (his parts push and the
// job cards stay in the Service floor). Once: the owner can give it back in Logins.
const PRASAD_NO_INV = 'Sam 8 Dec: no Inventory for Prasad';
function prasadNoInventory() {
  if (db.prepare('SELECT 1 FROM audit WHERE what = ?').get(PRASAD_NO_INV)) return;
  db.prepare("DELETE FROM panels WHERE portal = 'inventory' AND login_id IN (SELECT id FROM logins WHERE person = 'prasad' AND owner = 0)").run();
  db.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'update', PRASAD_NO_INV);
}
// Sam 8 Dec 9:37 PM IST: "फाइंड पार्ट वाला ऑप्शन मेरे को सर्विस एडवाइज़र के अंदर भी चाहिए": Find Part at the top for the service
// advisors (Sharath, Syed, Yaseen Raza). Once: a tick the owner takes off later in Logins stays off.
const ADV_FIND_PART = 'Sam 8 Dec 9:37 PM: Find Part for the service advisors';
const ADVISORS = ['sharath', 'syed', 'yaseenraza'];
function advisorsFindPart() {
  if (db.prepare('SELECT 1 FROM audit WHERE what = ?').get(ADV_FIND_PART)) return;
  for (const l of db.prepare(`SELECT id, tools FROM logins WHERE owner = 0 AND person IN (${ADVISORS.map(() => '?').join(',')})`).all(...ADVISORS)) {
    if (l.tools == null) continue;   // NULL = every page already
    const has = new Set(String(l.tools).split(',').filter(k => TOOL_KEYS.includes(k)));
    has.add('cat');
    db.prepare('UPDATE logins SET tools = ? WHERE id = ?').run(TOOL_KEYS.filter(k => has.has(k)).join(','), l.id);
  }
  db.prepare('INSERT INTO audit (at, who, what) VALUES (?,?,?)').run(new Date().toISOString(), 'update', ADV_FIND_PART);
}
const TOOL_KEYS = ['gaadi', 'cat', 'enq'];
// Sam 8 Dec 9:37 PM IST: the attendance inside the panel (the menu's Attendance, the attendance admin in this screen, no second
// sign in): the owners see everyone; these managers only their own staff and give and approve their leaves. The departments
// are their team the first time they open it (staff with no manager yet); the owner changes anyone's manager on Staff > Edit.
const ATT_MANAGERS = {
  sultan: { r: 'mechanic_manager', d: ['mechanic', 'service_advisor', 'washing'] },
  ganesh: { r: 'bs_pharma_manager', d: ['bs_pharma_warriors'] },
  mehek: { r: 'motor_lab_manager', d: ['motor_lab'] },
};
const attOk = s => !!s && (!!s.owner || Object.prototype.hasOwnProperty.call(ATT_MANAGERS, s.person || ''));
// who is signed in, for the attendance (x-bs-gate-user, trusted there only with the key the two share)
// (an owner also names the managers, so their logins and teams are there the first time the owner opens it)
const attOne = (l, m) => ({ p: String(l.phone || '').replace(/\D/g, '').slice(-10), e: String(l.email || '').trim().toLowerCase(), n: String(l.name || '').trim(), ...(m ? { r: m.r, d: m.d } : {}) });
const attWho = s => {
  if (!attOk(s)) return null;
  if (!s.owner) return { ...attOne(s, ATT_MANAGERS[s.person]), o: 0 };
  const m = Object.entries(ATT_MANAGERS).map(([k, v]) => { const l = one('SELECT name, email, phone FROM logins WHERE person = ? AND owner = 0 AND active = 1', k); return l ? attOne(l, v) : null; }).filter(Boolean);
  return { ...attOne(s, null), o: 1, m };
};
const toolsOf = l => (l.owner || l.tools == null ? [...TOOL_KEYS] : String(l.tools).split(',').filter(k => TOOL_KEYS.includes(k)));
const toolOk = (l, k) => toolsOf(l).includes(k);
// Sam 8 Dec 9:33 IST (his list, login by login, from the doc "ERP sidebar by login"): the menu items a staff login does not see,
// by panel and by the item's name in the menu. The one screen leaves them out (shell.js); the pages stay as they are. The shared
// Counter logins follow the counter staff. Tabs inside a page (Sultan's Reports) are left out by the panel itself.
const COUNTER_STAFF = ['shoukat', 'radhika', 'manjula', 'taslim', 'yaseenkhatib', 'nazneen', 'raghu', 'anand'];
const MENU_HIDE = {
  ganesh: { inventory: ['Upload vendor bill', 'Dues & payments', 'Payment calendar'] },   // Misba uploads the vendor bills
  sultan: { floor: ['Today'], cashier: ['Today'] },                                    // the Cashier: only Ready vehicles
  sajiya: { admin: ['Settings'] },                                                     // no Admin settings for any staff
  saniya: { admin: ['Finalize job card'], inventory: ['Upload vendor bill', 'My uploads', 'Vendors', 'Transfers DVG ⇄ RNR'] },   // Inventory: parts list + MRP (Sam 16 Dec)
  counter: { admin: ['Finalize job card'] },   // Orders stays: Pre-orders + Customer approvals are the counters' work (Sam 8 Dec 10:40 IST)
  advisor: { cashier: ['Today'] },                                                     // the Cashier: only Ready vehicles
  samiulla: { floor: ['Online bookings', 'Mechanics'] },                               // Mechanic floor, Trays, Bays, Job cards
  misba: { inventory: ['Transfers DVG ⇄ RNR'], admin: ['Transfer'] },                  // Sam 8 Dec 6:13 PM IST: no DVG ⇄ RNR stock transfer at the reception
};
const hideOf = s => {
  if (s.owner) return {};
  const k = s.person;
  if (COUNTER_STAFF.includes(k) || (!k && /^counter\s*\d/i.test(String(s.name || '').trim()))) return MENU_HIDE.counter;
  if (ADVISORS.includes(k)) return MENU_HIDE.advisor;
  return (k && Object.prototype.hasOwnProperty.call(MENU_HIDE, k) && MENU_HIDE[k]) || {};
};
const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
const audit = (who, what) => run('INSERT INTO audit (at, who, what) VALUES (?,?,?)', now(), who, what);
catalogue.init({ all, now });

// ---------------- passwords and PINs ----------------------------------------------------------------------------------
const hashPass = p => { const salt = crypto.randomBytes(16).toString('hex'); return `scrypt$${salt}$${crypto.scryptSync(String(p), salt, 32).toString('hex')}`; };
const passOk = (p, stored) => { const [, salt, h] = String(stored).split('$'); if (!salt || !h) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(String(p), salt, 32), Buffer.from(h, 'hex')); };
// a panel PIN is needed again to sign in to that panel, so it is kept encrypted (AES-256-GCM, key from GATE_KEY)
const key = () => { if (!env('GATE_KEY')) throw err(500, 'GATE_KEY is missing in .env'); return crypto.createHash('sha256').update(env('GATE_KEY')).digest(); };
function seal(pin) { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(String(pin), 'utf8'), c.final()]); return [iv, c.getAuthTag(), enc].map(b => b.toString('base64')).join('.'); }
function unseal(v) { const [iv, tag, enc] = String(v).split('.').map(x => Buffer.from(x, 'base64'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv); d.setAuthTag(tag); return Buffer.concat([d.update(enc), d.final()]).toString('utf8'); }
const digits = s => String(s || '').replace(/\D/g, '').slice(-10);
const goodEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
// what a person types to sign in: an email (any case) or a mobile number (spaces, +91 are fine)
const loginKey = v => { const t = String(v || '').trim(); return t.includes('@') ? t.toLowerCase() : digits(t); };
const showPhone = p => (p ? String(p).replace(/(\d{5})(\d{5})/, '$1 $2') : '');
const idOf = l => l.email || showPhone(l.phone);

// First run: the owner's login, with every panel. The password is printed once in the log.
function firstRun() {
  if (one('SELECT 1 FROM logins LIMIT 1')) return null;
  const email = (env('GATE_OWNER_EMAIL') || 'owner@bikesurgeon.online').toLowerCase();
  const pass = env('GATE_OWNER_PASSWORD') || crypto.randomBytes(6).toString('base64url');
  const id = Number(run('INSERT INTO logins (name, email, pass, owner, created_at) VALUES (?,?,?,1,?)', 'Saddam', email, hashPass(pass), now()).lastInsertRowid);
  KEYS.forEach((k, i) => run('INSERT INTO panels (login_id, portal, phone, pin, pos) VALUES (?,?,?,?,?)', id, k, OWNER_AS[k],
    seal(env('PIN_' + k.toUpperCase()) || env('START_PIN') || '1234'), i));
  return { email, pass };
}

// ---------------- sessions --------------------------------------------------------------------------------------------
// 5 wrong passwords on one mobile number or email: that login waits 10 minutes (kept in memory, a restart clears it).
// The owner setting a new password (or switching the login on) in Logins opens it at once.
const fails = new Map(), LOCK_MS = 10 * 60 * 1000;
const lockLeft = k => { const f = k && fails.get(k); return f && f.n >= 5 ? Math.max(0, LOCK_MS - (Date.now() - f.at)) : 0; };
const lockMin = l => Math.ceil(Math.max(lockLeft(l.phone), lockLeft(l.email)) / 60000);
function cookieOf(req) { const m = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '=')); return m ? m.slice(COOKIE.length + 1) : ''; }
const setCookie = (res, v, age) => res.setHeader('Set-Cookie', `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${env('COOKIE_SECURE') === '1' ? '; Secure' : ''}`);

// ---------------- staff sign-in inside the customer app (Sam, 1 Dec) ---------------------------------------------------
// Hidden in the customer app: its mobile number box takes an email only after it is held down, and an email asks for the
// password. The app (its own address inside the phone: https://localhost on Android) sends email + password to
// /__gate/app-login (the same check, 5-try lock and audit as the sign-in page) and gets a one-time ticket for 1 minute; it
// then opens /__gate/app-in?t=<ticket> in its own screen, which sets this front door's cookie there and opens the one screen.
// bs_app remembers the app's address there, so signing out (or a finished sign-in) inside the app goes back to the app.
const APP_ORIGINS = new Set(['https://localhost', 'capacitor://localhost', ...env('APP_ORIGINS').split(',').map(s => s.trim()).filter(Boolean)]);
const tickets = new Map(), TICKET_MS = 60 * 1000;
function appOrigin(req) {
  const c = (req.headers.cookie || '').split(/;\s*/).find(x => x.startsWith('bs_app='));
  let o = ''; try { o = c ? decodeURIComponent(c.slice(7)) : ''; } catch { o = ''; }
  return APP_ORIGINS.has(o) ? o : '';
}
// 1 Dec (Sam's phone: the app opened this sign-in page instead of the customer app): the app opens this front door from its own
// page, so the address it came from is the app's even when the phone lost this front door's cookies (bs_app with them)
function appRef(req) {
  let o = ''; try { o = new URL(String(req.headers.referer || '')).origin; } catch { o = ''; }
  return APP_ORIGINS.has(o) ? o : '';
}
const appCookie = o => `bs_app=${encodeURIComponent(o)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${400 * 86400}${env('COOKIE_SECURE') === '1' ? '; Secure' : ''}`;
// 2 Dec (Sam: "Rihan ka portal login kiya, app band karke khola to customer app ya Try again"): a phone can lose the cookie of its
// app screen when the app is closed from the recent apps (written later), so the app also keeps a key of its own (made at the
// app's staff sign-in, 60 days, longer with each use). On every start the app posts it to /__gate/app-resume and gets a
// one-time ticket like the sign-in's: its cookie again (the session it still has, else a new one). Signing out there, a new
// password or a switched-off login ends the key; the app forgets it when it is sent back (?staff=out).
const KEY_DAYS = 60;
const keyUntil = () => new Date(Date.now() + KEY_DAYS * 864e5).toISOString();
function appCors(req, res, m) {
  const origin = String(req.headers.origin || '');
  if (!APP_ORIGINS.has(origin)) throw err(403, 'Cross-site request blocked.');
  res.setHeader('access-control-allow-origin', origin); res.setHeader('vary', 'Origin');
  if (m === 'OPTIONS') {
    res.writeHead(204, { 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600' }); res.end(); return '';
  }
  if (m !== 'POST') throw err(405, 'Not allowed.');
  return origin;
}
function ticketFor(v) {
  const t = crypto.randomBytes(24).toString('base64url');
  for (const [k, x] of tickets) if (x.until < Date.now()) tickets.delete(k);
  tickets.set(sha(t), { ...v, until: Date.now() + TICKET_MS });
  return '/__gate/app-in?t=' + t;
}
async function appLogin(req, res, m) {
  const origin = appCors(req, res, m); if (!origin) return;
  const b = await body(req, 4000);
  const raw = signIn(b.login ?? b.email, b.password); preLogin(raw);
  const key = crypto.randomBytes(32).toString('base64url'), s = one('SELECT login_id FROM sessions WHERE token = ?', sha(raw));
  run('DELETE FROM app_keys WHERE expires < ?', now());
  run('INSERT INTO app_keys (key, login_id, origin, made, used, expires) VALUES (?,?,?,?,?,?)', sha(key), s.login_id, origin, now(), now(), keyUntil());
  run('UPDATE sessions SET app_key = ? WHERE token = ?', sha(key), sha(raw));
  return json(res, 200, { ok: true, open: ticketFor({ raw, origin }), key });
}
async function appResume(req, res, m) {
  const origin = appCors(req, res, m); if (!origin) return;
  const b = await body(req, 1000), k = String(b.key || '');
  const a = /^[\w-]{43}$/.test(k) ? one(`SELECT a.* FROM app_keys a JOIN logins l ON l.id = a.login_id WHERE a.key = ? AND a.expires > ? AND l.active = 1`, sha(k), now()) : null;
  if (!a || !panelsOf(a.login_id).length) throw err(401, 'Please sign in again.');
  run('UPDATE app_keys SET used = ?, expires = ? WHERE key = ?', now(), keyUntil(), a.key);
  return json(res, 200, { ok: true, open: ticketFor({ key: a.key, login: a.login_id, origin: a.origin }) });
}
function appIn(req, res, u) {
  const k = sha(u.searchParams.get('t') || ''), v = tickets.get(k); tickets.delete(k);
  if (!v || v.until < Date.now()) return redirect(res, session(req) ? '/' : '/__gate/login');
  let raw = v.raw;
  if (!raw) {   // the app's key: the session this phone still has, else a new one of its login
    const s = session(req);
    if (s && s.login_id === v.login) {
      if (s.app_key !== v.key) run('UPDATE sessions SET app_key = ? WHERE token = ?', v.key, s.token);
      res.setHeader('Set-Cookie', appCookie(v.origin)); return redirect(res, '/');
    }
    const first = panelsOf(v.login)[0];
    if (!first) return redirect(res, '/__gate/login');
    raw = crypto.randomBytes(32).toString('base64url');
    run('INSERT INTO sessions (token, login_id, portal, expires, app_key) VALUES (?,?,?,?,?)', sha(raw), v.login, first.portal, new Date(Date.now() + DAYS * 864e5).toISOString(), v.key);
    run('DELETE FROM sessions WHERE expires < ?', now());
    preLogin(raw);
  }
  const sec = env('COOKIE_SECURE') === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie', [`${COOKIE}=${raw}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${sec}`, appCookie(v.origin)]);
  return redirect(res, '/');
}
const keyOut = s => { if (s && s.app_key) run('DELETE FROM app_keys WHERE key = ?', s.app_key); };
function session(req) {
  const raw = cookieOf(req); if (!raw) return null;
  const s = one(`SELECT s.*, l.name, l.email, l.phone, l.owner, l.tools, l.person FROM sessions s JOIN logins l ON l.id = s.login_id
                 WHERE s.token = ? AND s.expires > ? AND l.active = 1`, sha(raw), now());
  if (!s) return null;
  if (!PORTALS[s.portal]) { const f = panelsOf(s.login_id)[0]; if (f) s.portal = f.portal; }   // its panel was taken out of the menu
  return { ...s, cookies: JSON.parse(s.cookies || '{}') };
}
const panelsOf = id => all('SELECT * FROM panels WHERE login_id = ? ORDER BY pos', id).filter(p => PORTALS[p.portal]);

function signIn(id, pass) {
  const k = loginKey(id);
  const left = Math.ceil(lockLeft(k) / 60000);
  if (left) throw err(429, `Too many wrong passwords. Try again in ${left} minute${left === 1 ? '' : 's'}, or ask the owner to set a new password in Logins.`);
  const typed = String(pass || ''), trimmed = typed.trim();   // a space copied at the end (e.g. from WhatsApp) does not count
  const l = k.includes('@') ? one('SELECT * FROM logins WHERE email = ? AND active = 1', k)
    : k.length === 10 ? one('SELECT * FROM logins WHERE phone = ? AND active = 1', k) : null;
  if (!l || !(passOk(typed, l.pass) || (trimmed !== typed && passOk(trimmed, l.pass)))) { const f = fails.get(k) || { n: 0 }; fails.set(k, { n: f.n + 1, at: Date.now() }); throw err(401, 'Wrong mobile number, email or password.'); }
  fails.delete(k);
  const first = panelsOf(l.id)[0];
  if (!first) throw err(403, 'This login has no panel yet. Ask the owner.');
  const raw = crypto.randomBytes(32).toString('base64url');
  run('INSERT INTO sessions (token, login_id, portal, expires) VALUES (?,?,?,?)', sha(raw), l.id, first.portal, new Date(Date.now() + DAYS * 864e5).toISOString());
  run('DELETE FROM sessions WHERE expires < ?', now());
  audit(idOf(l), 'sign in');
  return raw;
}

// Sign in to a panel as the person of this login: POST its own sign-in with phone + PIN, keep its cookie.
// One sign-in at a time per session and panel: a page asking while the sign-in runs waits for the same one.
const inFlight = new Map();
function panelLogin(s, portal) {
  const k = s.token + ':' + portal;
  if (!inFlight.has(k)) inFlight.set(k, panelLogin1(s, portal).finally(() => inFlight.delete(k)));
  return inFlight.get(k).then(c => { s.cookies[portal] = c; return c; });
}
// cookies of other panels may have been saved meanwhile: add ours to what is stored, never overwrite the rest
function saveCookie(s, portal, c) {
  const cur = JSON.parse((one('SELECT cookies FROM sessions WHERE token = ?', s.token) || {}).cookies || '{}');
  if (c) cur[portal] = c; else delete cur[portal];
  run('UPDATE sessions SET cookies = ? WHERE token = ?', JSON.stringify(cur), s.token);
}
// right after sign in: sign in to the login's panels while the browser loads the screen. Sam 14 Dec 4:48 PM IST ("login karta
// hoon to itna time kyun"): all at once (each panel is its own server), not one by one, so one stuck panel (15 s) does not
// hold up the sign-in of the others
function preLogin(raw) {
  const s = one('SELECT token, login_id FROM sessions WHERE token = ?', sha(raw)); if (!s) return;
  const ses = { ...s, cookies: {} };
  for (const p of panelsOf(s.login_id)) panelLogin(ses, p.portal).catch(() => {});
}
async function panelLogin1(s, portal) {
  const p = PORTALS[portal], row = one('SELECT * FROM panels WHERE login_id = ? AND portal = ?', s.login_id, portal);
  if (!p || !row) return Promise.reject(err(403, 'This login cannot open that panel.'));
  const body = JSON.stringify({ phone: row.phone, pin: unseal(row.pin) });
  return new Promise((resolve, reject) => {
    // agent false: a new connection for each panel sign in (a kept-open one that the panel closed at that moment gave "read ECONNRESET")
    const r = http.request({ host: '127.0.0.1', port: p.port, path: p.login, method: 'POST', timeout: 15000, agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body), 'x-forwarded-for': 'front-door' } }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', d => { text += d; });
      res.on('end', () => {
        const c = (res.headers['set-cookie'] || []).map(x => x.split(';')[0]).find(x => /=./.test(x));
        if (res.statusCode !== 200 || !c) { let m = ''; try { m = JSON.parse(text).error; } catch { /* not JSON */ } return reject(err(503, `Could not sign in to ${p.name}: ${String(m || 'status ' + res.statusCode).replace(/\.$/, '')}.${res.statusCode === 403 ? '' : ' The owner can fix the phone or PIN in Logins.'}`)); }   // 403 = the panel's own rule (e.g. desk backup not set today): its message says what to do
        s.cookies[portal] = c; saveCookie(s, portal, c);
        resolve(c);
      });
    });
    r.on('timeout', () => r.destroy(Object.assign(new Error('timeout'), { slow: true })));
    r.on('error', e => reject(Object.assign(err(503, e && e.slow ? `${p.name} is not answering just now (no answer in 15 seconds). Try again in a minute.` : `${p.name} is not running right now.`), { down: true })));
    r.end(body);
  });
}

// ---------------- passing requests to the panel -----------------------------------------------------------------------
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer', 'cookie', 'host']);
const BAR = '<script src="/__gate/bar.js" defer></script>';
// a panel shown inside the one screen: its own sidebar is hidden (the menu is the shell's) and its /api calls keep to this panel
// Speed (Sam, 5 Nov "login and loading take too long"): every .js / .css / .svg gets ?v=<version> in the page, and a
// versioned file is kept by the browser for a year (a new version has a new address, so an update is never stale).
// Pages (HTML) are never kept. This replaces emptying the browser cache at every sign in, which made each login cold.
const gateVer = {};
const gv = f => gateVer[f] || (gateVer[f] = crypto.createHash('sha1').update(fs.readFileSync(path.join(PUB, f))).digest('hex').slice(0, 10));
const versionGate = t => t.replace(/(\/__gate\/([a-z-]+\.(?:js|css|svg|jpg|png)))"/g, (m, u, f) => { try { return `${u}?v=${gv(f)}"`; } catch { return m; } });
const INSHELL_T = '<link rel="stylesheet" href="/__gate/inshell.css"><script src="/__gate/inshell.js"></script>';
const STATIC_RE = /\.(?:js|css|svg|png|jpg|webp|ico|woff2?)(?:\?|$)/i;
// version of a panel's own file = a hash of the file itself, read from the panel (on this server, fast) and kept 20 s
const assetVer = new Map();
function panelVer(portal, file) {
  const p = file.startsWith('/') ? file : '/' + file, k = portal + p, hit = assetVer.get(k);
  if (hit && Date.now() - hit.at < 20000) return Promise.resolve(hit.v);
  if (assetVer.size > 2000) assetVer.clear();
  return new Promise(resolve => {
    const r = http.request({ host: '127.0.0.1', port: PORTALS[portal].port, path: p, method: 'GET', timeout: 3000 }, res => {
      const h = crypto.createHash('sha1'); res.on('data', d => h.update(d));
      res.on('end', () => { const v = res.statusCode === 200 ? h.digest('hex').slice(0, 10) : ''; assetVer.set(k, { v, at: Date.now() }); resolve(v); });
    });
    r.on('timeout', () => r.destroy()); r.on('error', () => resolve('')); r.end();
  });
}
// Sam 11 Dec: every file the page names (also hls.light.min.js, the logos, the Service floor's live.js?v=30, ../player.js)
async function versionPanel(portal, t, pagePath = '/') {
  return speed.versionAll(t, pagePath, f => panelVer(portal, f));
}
const html0 = r => /text\/html/i.test(r.headers['content-type'] || '') && r.statusCode === 200;
// pre = '/p/<key>' when the panel is shown inside the one-screen menu (shell), '' for the old single-panel way
function forward(req, res, s, portal, retry, url = req.url, pre = '') {
  const p = PORTALS[portal];
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k) && !k.startsWith('x-gate')) headers[k] = v;
  headers.host = req.headers.host || '127.0.0.1';
  headers.cookie = s.cookies[portal];
  headers['x-forwarded-for'] = req.socket.remoteAddress || '';
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'http';
  // Sam 14 Dec 4:48 PM IST: a panel that does not answer its page at all (its server stuck) gave an endless "Loading…": a
  // page (not its data or downloads) with no answer in 25 s gets a clear message instead
  let slow = req.method === 'GET' && /text\/html/.test(req.headers.accept || '')
    ? setTimeout(() => { slow = null; up.destroy(Object.assign(new Error('slow'), { slow: true })); }, 25000) : null;
  const up = http.request({ host: '127.0.0.1', port: p.port, path: url, method: req.method, headers }, r => {
    if (slow) { clearTimeout(slow); slow = null; }
    // the panel's own session ran out: sign in again and try once more (only reads, a write is never sent twice)
    if (r.statusCode === 401 && retry && req.method === 'GET') {
      r.resume();
      return panelLogin(s, portal).then(() => forward(req, res, s, portal, false, url, pre), e => fail(req, res, e));
    }
    if (r.statusCode === 401) { delete s.cookies[portal]; saveCookie(s, portal, null); }
    const out = {};
    for (const [k, v] of Object.entries(r.headers)) if (!HOP.has(k) || k === 'transfer-encoding' && !html0(r)) out[k] = v;
    delete out['set-cookie'];                         // the panel's cookie stays here, the browser keeps only ours
    if (pre) {
      out['x-frame-options'] = 'SAMEORIGIN';          // the panel opens inside the one-screen menu (same site only)
      if (out.location && /^\/(?!\/)/.test(out.location) && !out.location.startsWith('/p/') && !out.location.startsWith('/__gate/')) out.location = pre + out.location;
    }
    const keep = pre && r.statusCode === 200 && /[?&]v=[0-9a-f]{10}(&|$)/.test(url) && STATIC_RE.test(url);
    if (keep) { out['cache-control'] = 'public, max-age=31536000, immutable'; delete out.vary; }   // versioned file of a panel
    // Sam 11 Dec: a picture or font of a panel named only by its JS (the counters' brand logos): kept 10 minutes, then shown at
    // once while the browser checks for a newer one (each panel has its own /p/<key>/ address, so no Vary: Cookie needed)
    else if (pre && r.statusCode === 200 && req.method === 'GET' && speed.PIC_RE.test(url.split('#')[0]) && !/^\/api\//.test(url)) {
      out['cache-control'] = 'public, max-age=600, stale-while-revalidate=2592000'; delete out.vary;
    }
    else { out['cache-control'] = 'no-cache'; out.vary = 'Cookie'; }   // the same /app.js is a different file in each panel
    if (/no-transform/i.test(String(r.headers['cache-control'] || ''))) out['cache-control'] += ', no-transform';   // the panel asks: sent as it is
    const html = html0(r) && req.method === 'GET';
    if (!html) return speed.pipeOut(req, res, r.statusCode, out, r);   // packed (br / gzip) when it is text
    out['cache-control'] = 'no-store';
    const parts = []; r.on('data', d => parts.push(d));
    r.on('end', async () => {
      let t = Buffer.concat(parts).toString('utf8');
      const INSHELL = versionGate(INSHELL_T);
      if (pre) {   // inside the one-screen menu
        t = /<head[^>]*>/i.test(t) ? t.replace(/<head[^>]*>/i, m => m + INSHELL) : INSHELL + t;
        t = speed.ownFonts(t, `/__gate/fonts.css?v=${gv('fonts.css')}`);   // the fonts from this server, not Google
        if (out['content-security-policy']) out['content-security-policy'] = speed.cspFonts(out['content-security-policy']);
        t = await versionPanel(portal, t, url.split(/[?#]/)[0]).catch(() => t);
      }
      else t = t.includes('</body>') ? t.replace('</body>', BAR + '</body>') : t + BAR;
      delete out.etag; delete out['last-modified']; delete out['content-length']; delete out['transfer-encoding'];
      speed.sendOut(req, res, 200, out, t);
    });
  });
  up.on('error', e => { if (slow) { clearTimeout(slow); slow = null; }
    fail(req, res, Object.assign(err(503, e && e.slow ? `${p.name} is not answering just now (no answer in 25 seconds). Try again in a minute.` : `${p.name} is not running right now.`), { down: true })); });
  if (req.method === 'GET' || req.method === 'HEAD') up.end(); else req.pipe(up);
}

// what the Service floor says about this login (owner, mechanic manager, parts login): asked with its own cookie, kept a minute
const FLOOR_ME = new Map();
function floorAsk(s) {
  return new Promise(resolve => {
    const r = http.request({ host: '127.0.0.1', port: PORTALS.floor.port, path: '/api/state', method: 'GET', timeout: 8000, agent: false,
      headers: { cookie: s.cookies.floor || '', 'x-forwarded-for': 'front-door' } }, res => {
      let t = ''; res.setEncoding('utf8'); res.on('data', d => { t += d; });
      res.on('end', () => { let j = null; try { j = JSON.parse(t); } catch { /* not JSON */ } resolve({ status: res.statusCode, j }); });
    });
    r.on('timeout', () => r.destroy()); r.on('error', () => resolve({ status: 0, j: null })); r.end();
  });
}
async function floorMe(s) {
  const hit = FLOOR_ME.get(s.token);
  if (hit && Date.now() - hit.at < 60000) return hit.me;
  if (!PORTALS.floor || !panelsOf(s.login_id).some(x => x.portal === 'floor')) return null;
  if (!s.cookies.floor) await panelLogin(s, 'floor');
  let r = await floorAsk(s);
  if (r.status === 401) { await panelLogin(s, 'floor'); r = await floorAsk(s); }
  if (r.status !== 200) throw err(503, 'The Service floor is not answering just now. Try again in a minute.');
  const me = r.j && r.j.me ? r.j.me : null;
  if (FLOOR_ME.size > 500) FLOOR_ME.clear();
  FLOOR_ME.set(s.token, { me, at: Date.now() });
  return me;
}

// a panel that is down or refuses the PIN answers 503 (not 502: Cloudflare hides a 502 behind its own page, so the message was lost)
function fail(req, res, e) {
  if (res.headersSent) return res.destroy();
  const status = e.status || 500;
  if (status >= 500 && status !== 503) console.error(e);
  const msg = status >= 500 && status !== 503 ? 'Something went wrong on the server.' : e.message;
  // Sam 16 Dec 12:56 PM IST ("Inventory is not running right now", every time): a panel that is starting again (an update
  // restarts it) or down opens by itself as soon as it answers: the page loads again every 5 seconds (bar.js; not for a sign-in problem)
  if (/text\/html/.test(req.headers.accept || '') && req.method === 'GET') return page(res, 'problem.html', status, { MSG: esc(msg),
    AGAIN: e.down ? '<meta name="bs-again" content="5">' : '',
    NEXT: e.down ? 'It opens by itself as soon as it is running again (an update restarts it for a few seconds).' : 'Try again in a minute. If it stays, tell the owner.' }, PROBLEM_CSP);
  json(res, status, { error: msg });
}
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function json(res, status, v) { speed.sendOut(res.req, res, status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }, JSON.stringify(v)); }
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
function page(res, file, status = 200, vars = {}, csp, keep) {
  const ext = path.extname(file), isHtml = ext === '.html';
  let t = fs.readFileSync(path.join(PUB, file), ext === '.jpg' || ext === '.png' || ext === '.woff2' ? null : 'utf8');   // the sign-in photo is sent as it is
  if (typeof t === 'string') { for (const [k, v] of Object.entries(vars)) t = t.split(`{{${k}}}`).join(v); }
  if (isHtml) t = versionGate(t);
  speed.sendOut(res.req, res, status, { 'content-type': TYPES[path.extname(file)], 'cache-control': isHtml ? 'no-store' : keep ? 'public, max-age=31536000, immutable' : 'no-cache',
    'content-security-policy': csp || "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin' }, t);
}
function body(req, limit = 100000) {
  return new Promise((resolve, reject) => { let n = 0; const parts = [];
    req.on('data', d => { n += d.length; if (n > limit) { reject(err(413, 'Too large.')); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { resolve(parts.length ? JSON.parse(Buffer.concat(parts).toString('utf8')) : {}); } catch { reject(err(400, 'Bad request.')); } });
    req.on('error', reject); });
}

// ---------------- the front door's own pages and API ------------------------------------------------------------------
const meOf = s => ({ name: s.name, email: idOf(s), owner: !!s.owner, portal: s.portal, portalName: PORTALS[s.portal] && PORTALS[s.portal].name,
  panels: panelsOf(s.login_id).map(p => ({ key: p.portal, name: PORTALS[p.portal].name, label: labelOf(p.portal, p.phone) })),
  gaadi: toolOk(s, 'gaadi'), cat: catalogue.on() && toolOk(s, 'cat'), enq: partbot.canSee(s, { toolOk }) ? partbot.newCount() : null, hide: hideOf(s), ml: mlLogin(s), att: attOk(s) });
// Sam 8 Dec 9:37 PM IST: a Moto Lab login (not an owner; The Moto Lab panel and otherwise only the panels it shares, kept to
// The Moto Lab inside them: Inventory, Accounts) sees the one screen in The Moto Lab's white and red, with its logo (shell.js)
const ML_SHARED = new Set(['motolab', 'inventory', 'accounts']);
function mlLogin(s) {
  if (s.owner) return false;
  const ps = panelsOf(s.login_id).map(p => p.portal);
  return ps.includes('motolab') && ps.every(p => ML_SHARED.has(p));
}
// the heading of a panel in a person's menu when the person sees only a part of it (Admin: "Bills", "Reports")
const labelOf = (portal, phone) => (one('SELECT label FROM people WHERE portal = ? AND phone = ?', portal, phone) || {}).label || '';
// who a phone is inside a panel: a real staff member (people) or a person of the sample data
function whoIn(portal, phone) {
  const r = one('SELECT name FROM people WHERE portal = ? AND phone = ?', portal, phone); if (r) return r.name;
  const p = PORTALS[portal] && PORTALS[portal].people.find(x => x[1] === phone); return p ? p[0] : '';
}
// the people of a panel for the Logins page: the real staff, then the sample people nobody replaced (shared counters ...)
function peopleOf(portal) {
  const real = all('SELECT name, phone, sample FROM people WHERE portal = ? ORDER BY name', portal);
  const gone = new Set(real.flatMap(r => [r.phone, r.sample]));
  return [...real.map(r => [r.name, r.phone]), ...PORTALS[portal].people.filter(p => !gone.has(p[1]))];
}
const viewLogin = l => ({ id: l.id, name: l.name, email: l.email || '', phone: l.phone || '', staff: !!l.person, owner: !!l.owner, active: !!l.active, locked: lockMin(l),
  tools: toolsOf(l), panels: panelsOf(l.id).map(p => ({ portal: p.portal, phone: p.phone, who: whoIn(p.portal, p.phone), label: labelOf(p.portal, p.phone) })) });
// the Vehicle number / Find Part / Website enquiries ticks of the Logins form: ['gaadi', 'cat', 'enq'] (any part) -> the stored word list
const toolsIn = v => (Array.isArray(v) ? TOOL_KEYS.filter(k => v.includes(k)).join(',') : null);

function savePanels(id, panels, keepOld) {
  if (!Array.isArray(panels) || !panels.length) throw err(400, 'Pick at least one panel.');
  const old = new Map(all('SELECT * FROM panels WHERE login_id = ?', id).map(p => [p.portal, p]));
  const rows = panels.map((p, i) => {
    if (!PORTALS[p.portal]) throw err(400, 'Unknown panel.');
    const phone = digits(p.phone); if (phone.length !== 10) throw err(400, `${PORTALS[p.portal].name}: the phone needs 10 digits.`);
    const pin = String(p.pin || '').trim();
    if (pin && !/^\d{4}$/.test(pin)) throw err(400, `${PORTALS[p.portal].name}: the PIN has 4 digits.`);
    const was = old.get(p.portal);
    // a staff member's own PIN of that panel (kept on their name-wise login) is used when none is typed
    const staff = one('SELECT p.pin FROM panels p JOIN logins l ON l.id = p.login_id WHERE l.person IS NOT NULL AND p.portal = ? AND p.phone = ? LIMIT 1', p.portal, phone);
    const sealed = pin ? seal(pin) : keepOld && was && was.phone === phone ? was.pin : staff ? staff.pin : seal(env('PIN_' + p.portal.toUpperCase()) || env('START_PIN') || '1234');
    return [id, p.portal, phone, sealed, i];
  });
  if (new Set(rows.map(r => r[1])).size !== rows.length) throw err(400, 'The same panel is there twice.');
  run('DELETE FROM panels WHERE login_id = ?', id);
  for (const p of old.values()) if (!PORTALS[p.portal]) rows.push([id, p.portal, p.phone, p.pin, 100 + p.pos]);   // panels taken out of the menu stay as they were
  for (const r of rows) run('INSERT INTO panels (login_id, portal, phone, pin, pos) VALUES (?,?,?,?,?)', ...r);
  run("UPDATE sessions SET cookies = '{}' WHERE login_id = ?", id);   // signs in to the panels again with the new details
}

async function gateRoute(req, res, u) {
  const p = u.pathname, m = req.method;
  if (p === '/__gate/app-login') return await appLogin(req, res, m);   // the customer app's staff sign-in (its own origin check)
  if (p === '/__gate/app-resume') return await appResume(req, res, m);   // the app opened again: its key (its own origin check)
  if (m === 'GET' && p === '/__gate/app-in') return appIn(req, res, u);
  if (p === '/__gate/app-vehicle') return await vehicles.appLookup(req, res, u, { json, err });   // the customer app's server: Add vehicle -> Find (VR Garage), its own key
  if (m !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw err(403, 'Cross-site request blocked.');
  if (m === 'GET' && p === '/__gate/login') {
    if (session(req)) return redirect(res, '/');
    const app = appOrigin(req) || appRef(req);   // inside the customer app: its own start screen (the staff sign-in is there)
    return app ? redirect(res, app + '/?staff=out') : page(res, 'login.html');
  }
  if (m === 'GET' && /^\/__gate\/(login\.js|login\.css|building\.jpg|logo-white\.svg|ml-logo\.png|bar\.js|logins\.js|gate\.css|logo\.svg|shell\.js|shell\.css|inshell\.js|inshell\.css|out\.js|gaadi\.js|gaadi\.css|fp\.js|fp\.css|appdb\.js|appdb\.css|appcust\.js|enq\.js|enq\.css|fonts\.css)$/.test(p)) return page(res, p.slice(8), 200, {}, undefined, /^v=[0-9a-f]{10}$/.test(u.search.slice(1)) && u.search.slice(3) === gv(p.slice(8)));
  // the fonts (fonts.css names them; they never change: a new font file gets a new name)
  if (m === 'GET' && /^\/__gate\/fonts\/(?:pjs|jbm)-latin(?:-ext)?\.woff2$/.test(p)) return page(res, p.slice(8), 200, {}, undefined, true);
  if (m === 'POST' && p === '/__gate/login') {
    const b = await body(req); const raw = signIn(b.login ?? b.email, b.password);
    setCookie(res, raw, DAYS * 86400); preLogin(raw); return json(res, 200, { ok: true });
  }
  const s = session(req);
  if (!s && m === 'GET' && (p === '/__gate/gaadi' || p === '/__gate/fp' || p === '/__gate/enq')) return req.headers['sec-fetch-dest'] === 'iframe' ? page(res, 'out.html', 200, {}, OUT_CSP) : redirect(res, '/__gate/login');
  if (!s) return m === 'GET' && (p === '/__gate/logins' || p === '/__gate/appdb' || p === '/__gate/appcust') ? redirect(res, '/__gate/login') : json(res, 401, { error: 'Please sign in again.' });
  if (m === 'POST' && p === '/__gate/logout') { run('DELETE FROM sessions WHERE token = ?', s.token); keyOut(s); setCookie(res, '', 0); return json(res, 200, { ok: true }); }
  if (m === 'GET' && p === '/__gate/me') return json(res, 200, { ...meOf(s), app: appOrigin(req) });   // app: shell.js remembers it (signed out: back to the app)
  if (m === 'POST' && p === '/__gate/switch') {
    const b = await body(req);
    if (!panelsOf(s.login_id).some(x => x.portal === b.portal)) throw err(403, 'This login cannot open that panel.');
    run('UPDATE sessions SET portal = ? WHERE token = ?', b.portal, s.token); return json(res, 200, { ok: true });
  }
  if (m === 'POST' && p === '/__gate/password') {
    const b = await body(req); const l = one('SELECT * FROM logins WHERE id = ?', s.login_id);
    if (!passOk(b.old || '', l.pass)) throw err(400, 'The current password is wrong.');
    if (String(b.password || '').length < 8) throw err(400, 'The new password needs at least 8 letters or numbers.');
    run('UPDATE logins SET pass = ? WHERE id = ?', hashPass(b.password), l.id);
    run('DELETE FROM sessions WHERE login_id = ? AND token <> ?', l.id, s.token); run('DELETE FROM app_keys WHERE login_id = ? AND key IS NOT ?', l.id, s.app_key || null);
    audit(idOf(l), 'changed own password');
    return json(res, 200, { ok: true });
  }
  // the Vehicle number page: only the logins that have it in their menu (Sam 30 Nov: the counter staff, the managers and the
  // owners). Its API stays open to every login: the panels ask it for a job card's vehicle (New job card, Cashier, Live floor).
  if (m === 'GET' && p === '/__gate/gaadi') {
    if (!toolOk(s, 'gaadi')) throw err(403, 'The Vehicle number page is not on for your login. The owner can switch it on in Logins.');
    return page(res, 'gaadi.html', 200, {}, GAADI_CSP);
  }
  if (p.startsWith('/__gate/api/vehicle')) return await vehicles.api(req, res, u, s, { json, body, err });
  // the part push of the Service floor (its parts login, the mechanic manager, the owners): the parts of a job card's vehicle
  if (p === '/__gate/api/vparts' || p.startsWith('/__gate/api/vparts/')) return await vparts.api(req, res, u, s, { json, body, err, floorMe });
  // Find Part, Bike Surgeon's own page (findpart.js): the menu's (the logins with the Find Part tick, the owners) and a job card's
  // (?jc=: the part push of the Service floor: its parts login, the mechanic manager, the owners)
  if (m === 'GET' && p === '/__gate/fp') {
    const a = await findpart.access(s, { floorMe, toolOk });
    if (u.searchParams.has('jc') && !a.jc && a.down) throw a.down;   // the Service floor not answering
    if (u.searchParams.has('jc') ? !a.jc : !(a.cat || a.jc)) throw err(403, u.searchParams.has('jc') ? "A job card's Find Part is for the parts login, the mechanic manager and the owners." : 'Find Part is not on for your login. The owner can switch it on in Logins.');
    return page(res, 'fp.html', 200, {}, FP_CSP);
  }
  if (p.startsWith('/__gate/api/fp/')) return await findpart.api(req, res, u, s, { body, floorMe, toolOk });
  if (p.startsWith('/__gate/fp/img/')) return await findpart.img(req, res, u, s, { floorMe, toolOk });
  // the menu's Find Part asks where it is (shell.js): Bike Surgeon's own page now, not Bike Pharma's (Sam 1 Dec 23:18 IST)
  if (m === 'GET' && p === '/__gate/cat-open') {
    if (!toolOk(s, 'cat')) throw err(403, 'Find Part is not on for your login. The owner can switch it on in Logins.');
    return json(res, 200, catalogue.on() ? { url: '/__gate/fp' } : { off: true });
  }
  // Website enquiries (partbot.js): what the website's chatbot was asked for (the customer's number, bike, parts) and what was
  // searched; the owners and the logins with its tick in Logins (Sam 8 Dec)
  if (p === '/__gate/enq' || p === '/__gate/api/enq' || p.startsWith('/__gate/api/enq/')) return await partbot.admin(req, res, u, s, { json, body, audit, idOf, toolOk, page });
  // owner only: the customer app's database (appdb.js: its tables, rows, SQL and CSV; every change in the audit list) and its
  // customers by mobile number, where a bike is deleted from a customer's app (App customers, Sam 11 Dec 6:43 PM IST)
  if (p === '/__gate/appdb' || p === '/__gate/appcust' || p.startsWith('/__gate/api/appdb/')) {
    if (!s.owner) throw err(403, 'Only the owners can open the app database.');
    if (m === 'GET' && p === '/__gate/appdb') return page(res, 'appdb.html', 200, {}, APPDB_CSP);
    if (m === 'GET' && p === '/__gate/appcust') return page(res, 'appcust.html', 200, {}, APPDB_CSP);
    return await appdb.api(req, res, u, s, { json, body, audit, idOf });
  }
  // owner only: the logins
  if (!s.owner) throw err(403, 'Only the owner can change logins.');
  if (m === 'GET' && p === '/__gate/logins') return page(res, 'logins.html');
  if (m === 'GET' && p === '/__gate/api/logins') return json(res, 200, { logins: all('SELECT * FROM logins ORDER BY owner DESC, name').map(viewLogin),
    portals: KEYS.map(k => ({ key: k, name: PORTALS[k].name, people: peopleOf(k) })) });
  if (m === 'POST' && p === '/__gate/api/logins') {
    const b = await body(req); const name = String(b.name || '').trim();
    const { email, phone } = loginIds(b, {});
    if (!name) throw err(400, 'Name is needed.');
    if (String(b.password || '').length < 8) throw err(400, 'The password needs at least 8 letters or numbers.');
    db.exec('BEGIN');
    try {
      const id = Number(run('INSERT INTO logins (name, email, phone, pass, owner, created_at, tools) VALUES (?,?,?,?,?,?,?)', name, email, phone, hashPass(b.password), b.owner ? 1 : 0, now(),
        toolsIn(b.tools) ?? '').lastInsertRowid);
      savePanels(id, b.panels, false); db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit(idOf(s), `added login ${email || phone}`); return json(res, 200, { ok: true });
  }
  const pm = p.match(/^\/__gate\/api\/logins\/(\d+)$/);
  if (m === 'PATCH' && pm) {
    const id = Number(pm[1]), l = one('SELECT * FROM logins WHERE id = ?', id); if (!l) throw err(404, 'No such login.');
    const b = await body(req);
    const name = b.name != null ? String(b.name).trim() : l.name;
    const { email, phone } = loginIds(b, l);
    if (!name) throw err(400, 'Name is needed.');
    if (b.password && String(b.password).length < 8) throw err(400, 'The password needs at least 8 letters or numbers.');
    const active = b.active == null ? l.active : b.active ? 1 : 0, owner = b.owner == null ? l.owner : b.owner ? 1 : 0;
    if (id === s.login_id && (!active || !owner)) throw err(400, 'You cannot switch off or demote your own login.');
    db.exec('BEGIN');
    try {
      run('UPDATE logins SET name = ?, email = ?, phone = ?, active = ?, owner = ? WHERE id = ?', name, email, phone, active, owner, id);
      if (toolsIn(b.tools) != null) run('UPDATE logins SET tools = ? WHERE id = ?', toolsIn(b.tools), id);
      if (b.password) {
        run('UPDATE logins SET pass = ? WHERE id = ?', hashPass(b.password), id); run('DELETE FROM sessions WHERE login_id = ? AND token <> ?', id, s.token);
        run('DELETE FROM app_keys WHERE login_id = ? AND key IS NOT ?', id, s.app_key || null);
      }
      if (b.panels) savePanels(id, b.panels, true);
      if (!active) { run('DELETE FROM sessions WHERE login_id = ?', id); run('DELETE FROM app_keys WHERE login_id = ?', id); }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    if (b.password || (active && !l.active)) for (const k of [l.phone, l.email, phone, email]) if (k) fails.delete(loginKey(k));   // a new password opens a locked login
    audit(idOf(s), `changed login ${email || phone}`); return json(res, 200, { ok: true });
  }
  throw err(404, 'Not found.');
}
// email and mobile number of a login from the Logins form (l = the login being changed, {} for a new one); one is enough
function loginIds(b, l) {
  const email = b.email != null ? String(b.email).trim().toLowerCase() || null : l.email || null;
  const typed = b.phone != null ? String(b.phone).trim() : null;
  const phone = typed != null ? digits(typed) || null : l.phone || null;
  if (typed && (typed.replace(/\D/g, '').length < 10 || !/^[6-9]/.test(phone))) throw err(400, 'The mobile number needs 10 digits.');
  if (!email && !phone) throw err(400, 'Give a mobile number or an email.');
  if (email && !goodEmail(email)) throw err(400, 'Type a proper email.');
  if (email && email !== l.email && one('SELECT 1 FROM logins WHERE email = ?', email)) throw err(409, 'This email already has a login.');
  if (phone && phone !== l.phone && one('SELECT 1 FROM logins WHERE phone = ?', phone)) throw err(409, 'This mobile number already has a login.');
  return { email, phone };
}
// Which panel a request is for: /p/<key>/... in the path, else the x-gate-p header (inshell.js adds it), else the page it came
// from (Referer /p/<key>/...: links, pictures, CSV downloads), else the panel of the session (the old one-panel way).
const KEYRE = /^\/p\/([a-z]+)(\/.*)?$/;
function refKey(req) {
  try { const m = new URL(req.headers.referer || '').pathname.match(KEYRE); return m && PORTALS[m[1]] ? m[1] : ''; } catch { return ''; }
}
function route(req, u) {
  const frame = req.headers['sec-fetch-dest'] === 'iframe';
  const m = u.pathname.match(KEYRE);
  if (m && PORTALS[m[1]]) { const path = m[2] || '/'; return { key: m[1], pre: '/p/' + m[1], path, url: path + u.search, frame }; }
  if (u.pathname === '/' || u.pathname === '/index.html') return { key: '', pre: '', path: u.pathname, url: req.url, frame };
  const h = String(req.headers['x-gate-p'] || ''); const key = PORTALS[h] ? h : refKey(req);
  return { key, pre: key ? '/p/' + key : '', path: u.pathname, url: req.url, frame };
}
const SHELL_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; script-src 'self'; frame-src 'self'; frame-ancestors 'none'";
const PROBLEM_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; frame-ancestors 'self'";
const OUT_CSP = "default-src 'self'; script-src 'self'; frame-ancestors 'self'";
const GAADI_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; connect-src 'self'; frame-ancestors 'self'";
const FP_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; script-src 'self'; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'";
const APPDB_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
function redirect(res, to) { res.writeHead(302, { location: to, 'cache-control': 'no-store' }); res.end(); }

async function handle(req, res) {
  const u = new URL(req.url, 'http://x');
  try {
    if (u.pathname === '/healthz') return json(res, 200, { ok: true });
    if (shoplink.wants(req, u)) return shoplink.forward(req, res, fail);   // Sam 16 Dec: changes are made at the shop server
    if (u.pathname === '/__gate/link') return await shoplink.link(res, json);
    if (u.pathname === '/attendance' || u.pathname.startsWith('/attendance/')) return attendance.handle(req, res, u, fail, attendance.gated(u) ? attWho(session(req)) : null);
    if (u.pathname === '/.well-known/assetlinks.json') return attendance.assetlinks(req, res);   // the attendance's Android app
    if (u.pathname.startsWith('/__gate/cat/t/')) return await catalogue.handle(req, res, u);   // the Catalogue page: its ticket, no cookie (sealed off)
    if (u.pathname === '/__pub/mech-onboard') return await mechob.handle(req, res);   // Bike Pharma's server (its own signature check)
    if (u.pathname.startsWith('/__pub/')) return await partbot.handle(req, res, u);   // the website's chatbot (no sign in; its own origin check)
    if (u.pathname.startsWith('/__gate/')) return await gateRoute(req, res, u);
    if (req.method === 'GET' && (u.pathname === '/appdb' || u.pathname === '/appdb/')) return redirect(res, '/__gate/appdb');   // easy to type
    if (req.method === 'GET' && (u.pathname === '/appcust' || u.pathname === '/appcust/')) return redirect(res, '/__gate/appcust');
    const s = session(req);
    const r = route(req, u);
    if (!s) {
      if (req.method !== 'GET' || r.path.startsWith('/api/')) return json(res, 401, { error: 'Please sign in again.' });
      if (r.frame) return page(res, 'out.html', 200, {}, OUT_CSP);   // inside the menu: the whole screen goes to sign in
      const app = appOrigin(req) || appRef(req);   // the app opened without a sign in here: its own start screen
      return redirect(res, app ? app + '/?staff=out' : '/__gate/login');
    }
    // a panel's own "sign out" signs out of the front door
    if (req.method === 'POST' && (r.path === '/api/logout' || r.path === '/api/auth/logout')) {
      run('DELETE FROM sessions WHERE token = ?', s.token); keyOut(s); setCookie(res, '', 0); return json(res, 200, { ok: true });
    }
    // the one screen (Sam, 5 Nov): every panel of this login in one menu. A frame asking for '/' gets its panel's /p/ page.
    if (req.method === 'GET' && !r.key && (r.path === '/' || r.path === '/index.html')) {
      if (!r.frame) {
        const ra = appRef(req); if (ra && appOrigin(req) !== ra) res.setHeader('Set-Cookie', appCookie(ra));   // the app's cookie again
        return page(res, 'shell.html', 200, {}, SHELL_CSP);
      }
      return redirect(res, `/p/${refKey(req) || s.portal}/`);
    }
    const portal = r.key || s.portal;
    if (!panelsOf(s.login_id).some(x => x.portal === portal)) throw err(403, 'This login cannot open that panel any more.');
    if (!s.cookies[portal]) await panelLogin(s, portal);
    forward(req, res, s, portal, true, r.url, r.pre);
  } catch (e) { fail(req, res, e); }
}

function start(port = Number(env('PORT') || 3022)) {
  open();
  const first = firstRun();
  if (first) console.log(`First run: owner login ${first.email}, password ${first.pass} (change it after signing in: Logins > your name).`);
  const server = http.createServer(handle);
  server.listen(port, () => console.log(`Bike Surgeon front door on http://localhost:${port}`));
  if (process.env.SHOP_MODE !== 'online') vehicles.start();   // Sam 16 Dec: the online mirror asks nothing by itself; the shop does
  return server;
}

if (require.main === module) start();
module.exports = { start, open, handle, firstRun, seal, unseal, hashPass, loginKey, _db: () => db };   // _db: for the tests
