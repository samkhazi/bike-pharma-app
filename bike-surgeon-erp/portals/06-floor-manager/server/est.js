// The job card's estimate on the Service floor (Sam, 14 Dec 2026 1:23 PM IST: "the estimate option to the service advisors ...
// they need a estimate share option to the customer ... it will go to the WhatsApp through the backend, from the smart ping";
// Figma "Estimate (14 Dec)" E1, E2): the advisor's Estimate button on the job card opens its labour, parts and total, Print / PDF
// and Send on WhatsApp. The admin panel works it out like the bill, makes the PDF and sends it (its server/estimate.js); this
// server asks it on this machine only (ADMIN_LOCAL, else http://127.0.0.1:3040) for the advisors, Sultan and the owners, with
// the login's name for "Prepared by" and the estimates' log. Nothing is written here.
'use strict';
const env = k => String(process.env[k] || '').trim();
const ADMIN = () => (env('ADMIN_LOCAL') || 'http://127.0.0.1:3040').replace(/\/+$/, '');
const plain = u => !!u && !u.idle && !u.mech && !u.pp && !u.pick && !u.fu;
const can = u => plain(u) && ['owner', 'service_manager', 'service_advisor'].includes(u.role);
const nameOf = u => String((u && u.name) || '').replace(/[^\p{L}\p{N} .'-]/gu, '').trim().slice(0, 60);
const int = v => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };
const NOT_YET = 'The admin panel has no estimates yet: the owner runs the update.';
const DOWN = 'The admin panel did not answer. Try again in a minute.';
// the admin panel's answer when it is not a yes: its own sentence, else why
const why = (r, j) => (r.status === 404 && !(j && j.error && j.error !== 'Not found.') ? NOT_YET : (j && j.error) || 'The estimate could not be made.');
const code = r => (r.status === 404 ? 409 : r.status >= 500 ? 502 : r.status);

function routes(app, requireUser) {
  // the job card's number, else the answer is sent here (text for the PDF tab, JSON for the page)
  const gate = (req, res, text) => {
    res.setHeader('Cache-Control', 'no-store');
    const n = int(req.params.id), bad = !can(req.user) ? [403, 'Only the advisors, Sultan and the owners make estimates.'] : !n ? [404, 'No such job card.'] : null;
    if (!bad) return n;
    res.status(bad[0]);
    if (text) res.type('text/plain').send(bad[1]); else res.json({ error: bad[1] });
    return 0;
  };
  // the lines, the total, the last one made and sent, and whether WhatsApp can send it
  app.get('/api/est/:id', requireUser, async (req, res) => {
    const n = gate(req, res); if (!n) return;
    let r; try { r = await fetch(`${ADMIN()}/api/pub/est/${n}`, { signal: AbortSignal.timeout(20000) }); } catch { return res.status(502).json({ error: DOWN }); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return res.json(j);
    res.status(code(r)).json({ error: why(r, j) });
  });
  // the last one made and sent, for the job card's bar (a quick read: no bill is worked out)
  app.get('/api/est/:id/last', requireUser, async (req, res) => {
    const n = gate(req, res); if (!n) return;
    let r; try { r = await fetch(`${ADMIN()}/api/pub/est/${n}/last`, { signal: AbortSignal.timeout(8000) }); } catch { return res.status(502).json({ error: DOWN }); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return res.json(j);
    res.status(code(r)).json({ error: why(r, j) });
  });
  // Print / PDF: the A4 estimate, written down as made by this login
  app.get('/api/est/:id/pdf', requireUser, async (req, res) => {
    const n = gate(req, res, true); if (!n) return;
    let r; try { r = await fetch(`${ADMIN()}/api/pub/est/${n}/pdf?by=${encodeURIComponent(nameOf(req.user))}`, { signal: AbortSignal.timeout(60000) }); }
    catch { return res.status(502).type('text/plain').send(DOWN); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); return res.status(code(r)).type('text/plain').send(why(r, j)); }
    const cd = String(r.headers.get('content-disposition') || '');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', /^inline; filename="[A-Za-z0-9 ._-]+"$/.test(cd) ? cd : `inline; filename="Estimate JC${n}.pdf"`);
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  // Send on WhatsApp: the admin panel sends the PDF from SmartPing to the job card's mobile (one tap = one message there)
  app.post('/api/est/:id/send', requireUser, async (req, res) => {
    const n = gate(req, res); if (!n) return;
    let r;
    try { r = await fetch(`${ADMIN()}/api/pub/est/${n}/send`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ by: nameOf(req.user) }), signal: AbortSignal.timeout(45000) }); }
    catch { return res.status(502).json({ error: 'The admin panel did not answer: the estimate may not have gone. Look at "Last sent" before sending again.' }); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return res.json(j);
    res.status(code(r)).json({ error: why(r, j) });
  });
}
module.exports = { routes, can };
