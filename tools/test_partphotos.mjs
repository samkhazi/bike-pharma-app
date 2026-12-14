import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import assert from 'node:assert';
import { addFound } from '../lib/partphotos.mjs';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-')); fs.mkdirSync(path.join(dir, 'part-photos'));
fs.writeFileSync(path.join(dir, 'part-photos', 'bajaj.json'), JSON.stringify({ DJ191061: ['DJ191061.jpg', 1234, 600, 400, 'g'], AB12: ['x/../AB12.jpg', 99, 1, 1, 's'] }));
const cat = { d: [[0,0,0,0,'1','DJ191061',0],[0,0,0,0,'2','DJ-191061',0],[0,0,0,0,'3','AB12',0],[0,0,0,0,'4','ZZ1',0]], phf: { AB12: [0,5,6,7,8] }, phz: ['old.zip'] };
addFound(cat, 'bajaj', dir);
assert.deepEqual(cat.phf.DJ191061, [1, 0, 1234, 600, 400]); assert.deepEqual(cat.phf['DJ-191061'], [1, 0, 1234, 600, 400]);
assert.deepEqual(cat.phf.AB12, [0,5,6,7,8]); assert.equal(cat.phz[1], 'catalogues/part-photos/bajaj/DJ191061.jpg'); assert.equal(cat.phz.length, 2);
assert.equal(cat.phs.DJ191061, 'g'); assert.ok(!cat.phf.ZZ1);
const c2 = { d: [[0,0,0,0,'1','DJ191061',0]], ph: {} }; addFound(c2, 'bajaj', dir); assert.ok(!c2.phf);
const c3 = { d: [[0,0,0,0,'1','DJ191061',0]] }; addFound(c3, 'honda', dir); assert.deepEqual(c3.phf, undefined);
console.log('ok');
// our own shop photo wins over a web one, from part-photos/shop/
fs.writeFileSync(path.join(dir, 'part-photos', 'shop.json'), JSON.stringify({ DJ191061: ['abc-c.jpg', 555, 800, 800, 'o'] }));
const c4 = { d: [[0,0,0,0,'1','DJ191061',0]] }; addFound(c4, 'bajaj', dir);
assert.deepEqual(c4.phf.DJ191061, [0, 0, 555, 800, 800]); assert.equal(c4.phz[0], 'catalogues/part-photos/shop/abc-c.jpg'); assert.equal(c4.phs.DJ191061, 'o');
const c5 = { d: [[0,0,0,0,'1','DJ191061',0]] }; addFound(c5, 'honda', dir); assert.equal(c5.phs.DJ191061, 'o');
console.log('ok 2');
