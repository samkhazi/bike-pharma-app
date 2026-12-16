'use strict';
// SQLite mirror of a panel's own database file (Sam 16 Dec: the shop works without internet).
// The SHOP SERVER is the boss of every panel's SQLite file: only there do the panels write. Triggers on every table put the
// key of each changed row in _sync_log; changes() reads them with the row as it is now; apply() writes them into the same
// file on the online server (the mirror), with the triggers there quiet. Rows only: the schema comes from the panels' own
// code (the same update runs on both servers); a column the mirror does not have yet is left out until it has it.
const { DatabaseSync } = require('node:sqlite');

const SKIP = /^(sqlite_|_sync_)/;
const qi = n => '"' + String(n).replace(/"/g, '""') + '"';
const ql = s => "'" + String(s).replace(/'/g, "''") + "'";

function open(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 8000;');
  return db;
}

// the tables and their keys: the PRIMARY KEY columns, else the rowid
function tables(db) {
  const out = [];
  for (const { name, sql } of db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table'").all()) {
    if (SKIP.test(name) || /^CREATE\s+VIRTUAL/i.test(sql || '')) continue;
    const cols = db.prepare(`PRAGMA table_info(${qi(name)})`).all();
    const pk = cols.filter(c => c.pk > 0).sort((a, b) => a.pk - b.pk).map(c => c.name);
    const noRowid = /WITHOUT\s+ROWID/i.test(sql || '');
    out.push({ name, cols: cols.map(c => c.name), pk: pk.length ? pk : (noRowid ? cols.map(c => c.name) : ['rowid']) });
  }
  return out;
}

// triggers on every table (again after each update: a new table gets them too). Quiet while this file is being mirrored.
function install(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS _sync_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, pk TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS _sync_state (k TEXT PRIMARY KEY, v TEXT);
    INSERT OR IGNORE INTO _sync_state VALUES ('applying', '0');`);
  const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'trigger' AND name LIKE '\\_sync\\_%' ESCAPE '\\'").all().map(r => r.name));
  let made = 0;
  for (const t of tables(db)) {
    const key = r => `json_array(${t.pk.map(c => `${r}.${qi(c)}`).join(', ')})`;
    const quiet = `(SELECT v FROM _sync_state WHERE k = 'applying') = '0'`;
    const sig = `${t.pk.join(',')}`.replace(/[^A-Za-z0-9_,]/g, '');
    for (const [op, r] of [['INSERT', 'NEW'], ['UPDATE', 'NEW'], ['DELETE', 'OLD']]) {
      const name = `_sync_${op[0].toLowerCase()}_${t.name}_${sig}`;
      if (have.has(name)) { have.delete(name); continue; }
      const extra = op === 'UPDATE' ? `INSERT INTO _sync_log (tbl, pk) SELECT ${ql(t.name)}, ${key('OLD')} WHERE ${key('OLD')} <> ${key('NEW')};` : '';
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${qi(name)} AFTER ${op} ON ${qi(t.name)} WHEN ${quiet} BEGIN
        INSERT INTO _sync_log (tbl, pk) VALUES (${ql(t.name)}, ${key(r)}); ${extra} END;`);
      made++;
    }
  }
  for (const old of have) db.exec(`DROP TRIGGER IF EXISTS ${qi(old)}`);   // a table that changed its key
  return made;
}

function where(t) { return t.pk.map(c => `${c === 'rowid' ? 'rowid' : qi(c)} IS ?`).join(' AND '); }

// the changes after seq `since` (each row once, as it is now; null = deleted), at most `limit` log lines
function changes(db, since = 0, limit = 2000) {
  const log = db.prepare('SELECT seq, tbl, pk FROM _sync_log WHERE seq > ? ORDER BY seq LIMIT ?').all(since, limit);
  if (!log.length) return { upto: since, items: [] };
  const T = Object.fromEntries(tables(db).map(t => [t.name, t]));
  const last = new Map();
  for (const l of log) { const k = l.tbl + '\u0000' + l.pk; last.delete(k); last.set(k, l); }   // order of the last change
  const items = [];
  for (const l of last.values()) {
    const t = T[l.tbl]; if (!t) continue;                                     // table dropped since
    const key = JSON.parse(l.pk);
    const sel = t.pk[0] === 'rowid' ? `SELECT rowid AS "__rowid", * FROM ${qi(t.name)}` : `SELECT * FROM ${qi(t.name)}`;
    const row = db.prepare(`${sel} WHERE ${where(t)}`).get(...key) || null;
    items.push({ tbl: t.name, pk: t.pk, key, row: row && Object.fromEntries(Object.entries(row).map(([c, v]) => [c, v instanceof Uint8Array ? { b64: Buffer.from(v).toString('base64') } : v])) });
  }
  return { upto: log[log.length - 1].seq, items };
}

// written into the mirror in one transaction, triggers quiet
function apply(db, items) {
  const T = Object.fromEntries(tables(db).map(t => [t.name, t]));
  let n = 0, skipped = 0;
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec("UPDATE _sync_state SET v = '1' WHERE k = 'applying'");
    for (const it of items) {
      const t = T[it.tbl]; if (!t) { skipped++; continue; }                   // the mirror's panel has no such table yet
      const pk = it.pk[0] === 'rowid' ? ['rowid'] : it.pk;
      const W = pk.map(c => `${c === 'rowid' ? 'rowid' : qi(c)} IS ?`).join(' AND ');
      if (!it.row) { db.prepare(`DELETE FROM ${qi(t.name)} WHERE ${W}`).run(...it.key); n++; continue; }
      const r = { ...it.row };
      if (pk[0] === 'rowid') { r.rowid = r.__rowid; delete r.__rowid; }
      const cols = Object.keys(r).filter(c => c === 'rowid' || t.cols.includes(c));
      const vals = cols.map(c => r[c] && typeof r[c] === 'object' && 'b64' in r[c] ? Buffer.from(r[c].b64, 'base64') : r[c]);
      if (pk[0] === 'rowid') db.prepare(`DELETE FROM ${qi(t.name)} WHERE rowid IS ?`).run(r.rowid);
      db.prepare(`INSERT OR REPLACE INTO ${qi(t.name)} (${cols.map(c => c === 'rowid' ? 'rowid' : qi(c)).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...vals);
      n++;
    }
    db.exec("UPDATE _sync_state SET v = '0' WHERE k = 'applying'");
    db.exec('COMMIT');
  } catch (e) { try { db.exec('ROLLBACK'); } catch {} throw e; }
  return { n, skipped };
}

// log lines the mirror has (and every line older than a week) go
function prune(db, upto) {
  db.prepare("DELETE FROM _sync_log WHERE seq <= ?").run(upto);
}
const top = db => Number((db.prepare("SELECT seq AS s FROM sqlite_sequence WHERE name = '_sync_log'").get() || { s: 0 }).s);   // the newest change ever (also after prune)
const getState = (db, k) => { const r = db.prepare('SELECT v FROM _sync_state WHERE k = ?').get(k); return r ? r.v : null; };
const setState = (db, k, v) => db.prepare('INSERT OR REPLACE INTO _sync_state VALUES (?, ?)').run(k, String(v));

module.exports = { open, tables, install, changes, apply, prune, top, getState, setState };
