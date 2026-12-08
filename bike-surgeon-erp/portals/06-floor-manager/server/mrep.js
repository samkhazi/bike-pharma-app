// Mechanics report today / Mechanics reports (Sam 8 Dec 2026 10:41 PM IST: the old Mechanics page's export, each mechanic's job
// cards, who did what, in Sameer's portal too). The admin panel makes the report (its server/reports.js, the same one the owner and
// the accountant see there); this server asks it on this machine only (ADMIN_LOCAL, else http://127.0.0.1:3040) for the mechanic
// manager's login (and a stand-in with his pages for the day) and the owners. Nothing is written anywhere.
'use strict';
const env = k => String(process.env[k] || '').trim();
const ADMIN = () => (env('ADMIN_LOCAL') || 'http://127.0.0.1:3040').replace(/\/+$/, '');
const can = u => !!u && !u.idle && (u.mech === true || u.role === 'owner');
const RANGES = new Set(['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'custom']);
const day = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
function qs(q, u) {
  const p = new URLSearchParams(), r = RANGES.has(String(q.range)) ? String(q.range) : 'today';
  p.set('range', r);
  if (r === 'custom') { const f = day(q.from), t = day(q.to); if (f) p.set('from', f); if (t) p.set('to', t); }
  if (u && u.name) p.set('by', String(u.name).slice(0, 60));
  return p.toString();
}
const NOT_YET = 'The admin panel has no mechanics report yet: the owner runs the update.';
function routes(app, requireUser) {
  const gate = (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (can(req.user)) return true;
    res.status(403).json({ error: 'Only the mechanic manager or the owner sees the mechanics reports.' });
    return false;
  };
  app.get('/api/mrep', requireUser, async (req, res) => {
    if (!gate(req, res)) return;
    let r;
    try { r = await fetch(`${ADMIN()}/api/pub/mech-report.json?${qs(req.query || {})}`, { signal: AbortSignal.timeout(20000) }); }
    catch { return res.status(502).json({ error: 'The admin panel did not answer. Try again in a minute.' }); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return res.json(j);
    res.status(r.status === 404 ? 409 : r.status >= 500 ? 502 : r.status).json({ error: r.status === 404 ? NOT_YET : j.error || 'The report could not be read.' });
  });
  app.get('/api/mrep.pdf', requireUser, async (req, res) => {
    if (!gate(req, res)) return;
    let r;
    try { r = await fetch(`${ADMIN()}/api/pub/mech-report.pdf?${qs(req.query || {}, req.user)}`, { signal: AbortSignal.timeout(60000) }); }
    catch { return res.status(502).type('text/plain').send('The admin panel did not answer. Try again in a minute.'); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); return res.status(r.status === 404 ? 409 : r.status >= 500 ? 502 : r.status).type('text/plain').send(r.status === 404 ? NOT_YET : j.error || 'The report could not be made.'); }
    const cd = String(r.headers.get('content-disposition') || '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', /^attachment; filename="[A-Za-z0-9._-]+"$/.test(cd) ? cd : 'attachment; filename="Mechanic-report.pdf"');
    res.end(Buffer.from(await r.arrayBuffer()));
  });
}
module.exports = { routes, can, qs };
