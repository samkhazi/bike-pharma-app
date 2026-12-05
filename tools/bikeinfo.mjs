// Read-only check of one number plate: what the RC said, and which bike photos the app found (no owner name, chassis or engine number).
// node tools/bikeinfo.mjs KA17HQ3297
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
const reg = String(process.argv[2] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const d = new DatabaseSync(path.join(process.env.DATA_DIR || 'data', 'bikepharma.sqlite'), { readOnly: true });
const r = reg && d.prepare('select v from kv where ns=? and k=?').get('rc', reg);
const x = r ? JSON.parse(r.v).r || {} : null;
console.log('RC', reg + ':', x ? JSON.stringify({ maker: x.maker, model: x.model, year: x.year, colour: x.colour, cc: x.cc, fuel: x.fuel }) : 'not looked up yet');
for (const b of d.prepare('select k,v from kv where ns=?').all('bikeimg')) { const v = JSON.parse(b.v); console.log('PHOTO', b.k, '=>', v.none ? 'none: ' + v.none : (v.slug || '') + ' | ' + (v.colour || ''), v.at || ''); }
