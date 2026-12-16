'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path');
const S = require('../sync/sqlsync');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sqs-'));
const mk = f => { const d = S.open(path.join(dir, f)); d.exec(`CREATE TABLE parts (id INTEGER PRIMARY KEY, name TEXT, stock INTEGER, pic BLOB);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT); CREATE TABLE marks (a TEXT, b TEXT, PRIMARY KEY (a, b)) WITHOUT ROWID;
  CREATE TABLE loose (x TEXT);`); return d; };
test('shop changes reach the mirror, quietly', () => {
  const shop = mk('shop.db'), web = mk('web.db');
  S.install(shop); S.install(web);
  shop.exec(`INSERT INTO parts (name, stock, pic) VALUES ('plug', 10, x'0102'), ('oil', 4, NULL);
    INSERT INTO settings VALUES ('a', '1'); INSERT INTO marks VALUES ('p', 'q'); INSERT INTO loose VALUES ('one'), ('two');`);
  shop.exec("UPDATE parts SET stock = stock - 2 WHERE id = 1; DELETE FROM parts WHERE id = 2; UPDATE settings SET key = 'b' WHERE key = 'a'; DELETE FROM loose WHERE x = 'one';");
  const c = S.changes(shop, 0);
  const r = S.apply(web, c.items);
  assert.ok(r.n > 0);
  assert.deepStrictEqual(web.prepare('SELECT id, name, stock, hex(pic) h FROM parts').all().map(x => ({ ...x })), [{ id: 1, name: 'plug', stock: 8, h: '0102' }]);
  assert.deepStrictEqual(web.prepare('SELECT * FROM settings').all().map(x => ({ ...x })), [{ key: 'b', value: '1' }]);
  assert.strictEqual(web.prepare('SELECT COUNT(*) n FROM marks').get().n, 1);
  assert.deepStrictEqual(web.prepare('SELECT x FROM loose').all().map(x => x.x), ['two']);
  assert.strictEqual(S.top(web), 0, 'the mirror logs nothing while applying');
  S.prune(shop, c.upto); assert.strictEqual(S.changes(shop, c.upto).items.length, 0);
  // a row the mirror made itself (a GET there) is overwritten by the shop's row with the same key
  web.exec("INSERT INTO parts (id, name, stock) VALUES (5, 'local', 1)");
  shop.exec("INSERT INTO parts (id, name, stock) VALUES (5, 'shop', 2)");
  S.apply(web, S.changes(shop, c.upto).items);
  assert.strictEqual(web.prepare('SELECT name FROM parts WHERE id = 5').get().name, 'shop');
});
test('a new table after an update gets triggers too; a column the mirror lacks is left out', () => {
  const shop = mk('s2.db'), web = mk('w2.db'); S.install(shop); S.install(web);
  shop.exec('CREATE TABLE extra (id INTEGER PRIMARY KEY, v TEXT, newcol TEXT)'); web.exec('CREATE TABLE extra (id INTEGER PRIMARY KEY, v TEXT)');
  S.install(shop); S.install(web);
  shop.exec("INSERT INTO extra VALUES (1, 'x', 'y')");
  S.apply(web, S.changes(shop, 0).items);
  assert.deepStrictEqual({ ...web.prepare('SELECT * FROM extra').get() }, { id: 1, v: 'x' });
});
