// The mechanic manager's steps after the work (Sam, 1 Dec 2026, Figma "Sameer job card flow"): Work done, then the customer's
// issues, then Service complete. The billing database has no place for them: Work done writes there what Pause writes
// (STREAM_STOPPED, completed_at = now, the mechanic free), so this panel keeps its own note of each job card here:
//   wd_at, wd_by   Work done: when and who
//   wd_ca          the completed_at Work done wrote: the note counts only while the job card still has it, so a pause or a
//                  new mechanic given in another app later makes it an old note (the job card is then paused or ongoing again)
//   sc_at, sc_by   Service complete: when and who
// server/mech.js writes the notes; server/billing.js shows them on the job card lists (wd, sc).
'use strict';
const db = require('./db');

let made = false, MAP = null, REV = 0;
function local() {
  if (made) return;
  db.get().exec('CREATE TABLE IF NOT EXISTS mm_flow (jc INTEGER PRIMARY KEY, wd_at TEXT, wd_by TEXT, wd_ca TEXT, sc_at TEXT, sc_by TEXT)');
  made = true;
}
// every note with a Work done, kept in memory (this panel is the only one that writes them)
function map() {
  if (!MAP) { local(); MAP = new Map(db.all('SELECT * FROM mm_flow WHERE wd_at IS NOT NULL').map(r => [Number(r.jc), r])); }
  return MAP;
}
const rev = () => REV;
const min16 = v => String(v ?? '').trim().replace('T', ' ').slice(0, 16);
// what a job card shows: ms = the mechanic portal's list of it ('o' ongoing, 's' paused or work done, 'c' completed),
// done = its completed_at. Work done counts on a 's' job card that still has the completed_at it wrote; a completed (billed)
// job card keeps what was noted before.
function stateOf(jc, ms, done) {
  const r = map().get(Number(jc));
  if (!r || !r.wd_at) return null;
  if (ms === 'c' || (ms === 's' && min16(r.wd_ca) !== '' && min16(r.wd_ca) === min16(done))) {
    return { wd: String(r.wd_at), wdBy: String(r.wd_by || ''), sc: String(r.sc_at || ''), scBy: String(r.sc_by || '') };
  }
  return null;
}
function put(jc, fields) {
  local();
  const id = Math.floor(Number(jc));
  db.run('INSERT INTO mm_flow (jc) VALUES (?) ON CONFLICT(jc) DO NOTHING', id);
  for (const [k, v] of Object.entries(fields)) db.run(`UPDATE mm_flow SET ${k} = ? WHERE jc = ?`, v, id);
  const r = db.one('SELECT * FROM mm_flow WHERE jc = ?', id);
  if (MAP) { if (r && r.wd_at) MAP.set(id, r); else MAP.delete(id); }
  REV++;
}
const workDone = (jc, by, at, ca) => put(jc, { wd_at: at, wd_by: by, wd_ca: ca, sc_at: null, sc_by: null });
const complete = (jc, by, at) => put(jc, { sc_at: at, sc_by: by });
// Start work again, or a mechanic given again: the bike is in work, the note is cleared (the issue marks stay where they are)
const clear = jc => { if (map().has(Math.floor(Number(jc)))) put(jc, { wd_at: null, wd_by: null, wd_ca: null, sc_at: null, sc_by: null }); };

module.exports = { stateOf, workDone, complete, clear, rev, _: { min16, reset: () => { MAP = null; made = false; } } };
