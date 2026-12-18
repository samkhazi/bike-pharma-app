'use strict';
const path = require('node:path');
const express = require('express');
process.env.TZ ||= 'Asia/Kolkata';

const db = require('./db');
const { seed } = require('./seed');
const { router } = require('./routes');
const auth = require('./auth');
// LIVE (28 Nov 2026, Sam: the service advisors' job card portal on the real data): the billing's job cards, read only
const live = require('./billing');
// 28 Nov 2026 (Sam: "new job card ... naya portal, naye steps"): the job card is made here and saved in the billing like the
// service app's own steps (server/newjc.js); it has a login of its own that may change only the job card tables
const newjc = require('./newjc');
// 29 Nov 2026 (Sam: "Sameer ka portal"): the mechanic manager's pages, saved like the old mechanic portal (server/mech.js)
const mech = require('./mech');
// 29 Nov 2026 (Sam: "Rihan ka pickup portal"): the customer app's home pickups, accepted and picked up here (server/pickup.js)
const pickup = require('./pickup');
// 2 Dec 2026 (Sam: parts from outside, the customer's OK): Nagaraj's asks on top of the floor, the advisor sends them to the
// customer's app (server/partask.js); it writes only its own columns of the admin panel's parts flow
const partask = require('./partask');
// 1 Dec 2026 (Sam: Sultan's and the owner's portal show every running bay with its camera): the bay cameras (server/cams.js)
const cams = require('./cams');
// 4 Dec 2026 (Sam, the workflow plan he said yes to, 10:19 IST): Reviews and Complete job card, the returns, Rihan's booking calls,
// Misba's follow-ups, Ready for pickup, the next service items, the admin panel's Pending vehicles (server/wf.js)
const wf = require('./wf');
// 5 Dec 2026 (Sam: the 23-point bike check 3 times, compulsory; Figma "Inspection (5 Dec)", his OK 11:13 IST): arrival, after
// work, final (server/insp.js)
const insp = require('./insp');
// 6 Dec 2026 (Sam's "HAA OKAY" 9:30 IST, Saddam's ask; Figma "Cover access (6 Dec)"): Sultan gives Prasad's parts push to Rihan and
// Sameer's mechanic floor to Ravi for one day, only while that person is away per the attendance (server/cover.js)
const cover = require('./cover');
// 8 Dec 2026 (Sam 10:41 PM IST: the old Mechanics page's export in Sameer's portal): Mechanics report today / Mechanics reports, made by
// the admin panel on this machine (server/mrep.js)
const mrep = require('./mrep');
// 11 Dec 2026 (Sam 11:35 AM IST, his "haan" 12:01 PM; Figma "Advisor job card (11 Dec)" A6, A6b, A7): the advisors, Sultan and the
// owners delete a job card, on its page and in the New job card steps; a copy is kept 30 days (server/jcdel.js)
const jcdel = require('./jcdel');
// 14 Dec 2026 (Sam 1:23 PM IST; Figma "Estimate (14 Dec)" E1, E2): the job card's estimate for the advisors, Sultan and the
// owners: its lines and total, Print / PDF and Send on WhatsApp, made and sent by the admin panel (server/est.js)
const est = require('./est');
// 18 Dec 2026 (Sam 3:47 PM IST: "रिमाइंडर कॉल ... 2500 किलोमीटर के बाद सर्विस कॉल ... ओल्ड डेटा भी"): each advisor's reminder calls, worked
// out from the job cards (daily running, 2500 km), the old service app's calls kept (server/remind.js)
const remind = require('./remind');
// 18 Dec 2026 (Sam 3:47 PM IST: "job card end mai har cutomser ka professional hai aur konsa villgae hai aur how do u know abhout
// bikesurgeon"): the New job card asks the three, Sultan and the owners see them counted on Customer sources (server/custsrc.js)
const custsrc = require('./custsrc');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'; frame-src 'self' https://www.google.com https://maps.google.com");
    next();
  });
  app.use('/api/newjc', express.json({ limit: '4mb' }));   // a photo of the new job card (one per request, about 100 kB)
  app.use('/api/insp', express.json({ limit: '2mb' }));     // a photo of one part of the bike check (under 900 kB)
  app.use(express.json({ limit: '50kb' }));
  // Writes must come from our own page (blocks cross-site form posts)
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET') return next();
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return res.status(403).json({ error: 'Cross-site request blocked.' });
    next();
  });
  // newjc: New job card is switched on, mm: the mechanic manager's buttons, pk: the pickups, pa: the customer's OK of a part from
// outside, app: the customer's app linked (update.sh asks)
  app.get('/healthz', (req, res) => res.json({ ok: true, newjc: newjc.on(), mm: mech.on(), pk: pickup.on(), pa: partask.on(), app: partask.appOn(), wf: true, insp: insp.on(), del: jcdel.on() }));
  if (live.on()) {
    // the pages read the billing (server/billing.js); the design's sample floor (its own tables) is never shown or sent
    const wrapA = fn => (req, res, next) => Promise.resolve().then(() => fn(req, res)).then(v => { if (!res.headersSent) res.json(v); }, next);
    // the signed-in user, marked when the login is the mechanic manager's (its number on the setting mech_mgr), the parts
    // login (parts_push) or the pickup's (the setting pickup); the pickup login changes nothing but its pickups, the parts login
    // nothing but its part push
    // (6 Dec, Cover access: a stand-in also gets the covered person's flag for the day, cover.js; a stand-in with no cover today
    // reads nothing but who they are; a login with more than one of these may change what any of them may)
    const requireUser = (req, res, next) => auth.requireUser(req, res, () => {
      mech.flag(req.user); pickup.flag(req.user); wf.flag(req.user); cover.flag(req.user);
      if (req.user.idle && !(req.method === 'GET' && (req.path === '/api/state' || req.path === '/api/cover/me'))) return res.status(403).json({ error: 'Nothing for this login today: Sultan opens the pages on a day they are needed.' });
      const lim = [
        [req.user.pick, p => p.startsWith('/api/pk/') || p.startsWith('/api/wf/bk/'), 'The pickup login can only do the pickups and the booking calls.'],
        // (Sam 4 Dec: and Given to the counter of a part For checking; Sam 18 Dec: and ↩ Return of a part on the bill)
        [req.user.pp, p => /^\/api\/mm\/jc\/\d+\/(parts|return)$/.test(p) || /^\/api\/wf\/pp\/\d+\/picked$/.test(p) || p === '/api/wf/chk/given', 'The parts login can only push or return parts.'],
        // Misba's login (the setting followup): only the booking follow-ups
        [req.user.fu, p => p.startsWith('/api/wf/fu/'), 'This login can only follow up the bookings.'],
      ].filter(x => x[0]);
      // the mechanic manager's login has no such limit (mech.js says what it may do)
      if (lim.length && !req.user.mech && req.method !== 'GET' && !lim.some(x => x[1](req.path))) return res.status(403).json({ error: lim.length === 1 ? lim[0][2] : 'This login can only change its own pages.' });
      next();
    });
    app.get('/api/live', requireUser, wrapA(req => live.live(req.user, (req.query || {}).rev)));
    app.get('/api/live/list', requireUser, wrapA(req => {
      const q = req.query || {}, tab = ['p', 'o', 'c', 'n', 'x', 'all'].includes(q.tab) ? q.tab : 'all';
      const age = ['today', 'week', 'old'].includes(q.age) ? q.age : '';
      return live.list({ tab, q: String(q.q || ''), mine: q.mine === '1', age, before: Number(q.before) || 0, n: Number(q.n) || 100 }, req.user);
    }));
    app.get('/api/live/jc/:id', requireUser, wrapA(req => live.card(req.params.id)));
    app.get('/api/state', requireUser, (req, res) => res.json({ live: true, me: req.user, newjc: newjc.on(), mm: mech.on(), pk: pickup.on(), del: jcdel.on() && jcdel.canDel(req.user) }));
    if (newjc.on()) newjc.routes(app, requireUser);
    if (mech.on()) mech.routes(app, requireUser);
    if (pickup.on()) pickup.routes(app, requireUser);
    if (partask.on()) partask.routes(app, requireUser);
    cams.routes(app, requireUser);
    wf.routes(app, requireUser);
    insp.routes(app, requireUser);
    cover.routes(app, requireUser);
    mrep.routes(app, requireUser);
    est.routes(app, requireUser);
    remind.routes(app, requireUser);
    custsrc.routes(app, requireUser, newjc.canMake);
    if (jcdel.on()) jcdel.routes(app, requireUser);
    // read only until switch day: approvals, bookings and mechanics are changed in the service app (the billing); a new job
    // card is made above (/api/newjc). Sign in, sign out, a PIN change and the other panels' feeds still work.
    app.use('/api', (req, res, next) => {
      if (req.method === 'GET' || req.method === 'HEAD' || /^\/auth\/(login|logout)$/.test(req.path) || /^\/users\/\d+\/pin$/.test(req.path) || /^\/import\//.test(req.path)) return next();
      res.status(403).json({ error: 'Read only: job cards are changed in the service app until switch day.' });
    });
    const page = (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.sendFile(path.join(__dirname, '..', 'public', 'live.html')); };
    app.get('/', page);
    app.get('/index.html', page);
  }
  app.use('/api', router);
  app.use(express.static(path.join(__dirname, '..', 'public'), { maxAge: '1h', index: 'index.html' }));
  app.use((err, req, res, next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : err.message });
  });
  return app;
}

// Copies the database to BACKUP_DIR once a day after 11 pm and keeps the last 30 copies (round 6, like the other portals).
function backup() {
  const dir = process.env.BACKUP_DIR;
  if (!dir) return null;
  const fs = require('node:fs'), C = require('./clock'), d = C.now();
  if (d.getHours() < 23) return null;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `portal-${C.ymd(d)}.db`);
  if (fs.existsSync(file)) return null;
  db.get().exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const old = fs.readdirSync(dir).filter(f => /^portal-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort().slice(0, -30);
  for (const f of old) fs.unlinkSync(path.join(dir, f));
  return file;
}
const backupTick = () => { try { const f = backup(); if (f) console.log(`Backup saved: ${f}`); } catch (e) { console.error('backup job', e); } };

function start(port = Number(process.env.PORT || 3000)) {
  db.open();
  if (seed()) console.log(`First run: sample workshop loaded. Sign in with 98765 43212 and PIN ${process.env.SEED_PIN || '1234'}.`);
  backupTick(); setInterval(backupTick, 5 * 60 * 1000).unref();
  // mechanic / bay to the Spares Maintainer portal and QC to the cashier, every minute until they go (round 7); LIVE: off
  // (they would send the sample floor), the billing's job cards are read every few seconds instead
  if (live.on()) { live.start().forEach(t => t.unref()); partask.start().forEach(t => t.unref()); wf.start().forEach(t => t.unref()); insp.start().forEach(t => t.unref()); cover.start().forEach(t => t.unref()); }
  else require('./links').start().forEach(t => t.unref());
  return createApp().listen(port, () => console.log(`Service Manager Portal on http://localhost:${port}${live.on() ? ' (LIVE: the billing\'s job cards)' : ''}`));
}

module.exports = { createApp, start, backup };
if (require.main === module) start();
