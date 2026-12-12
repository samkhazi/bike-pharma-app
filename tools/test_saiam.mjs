// 28i: SAI ABS body parts (tools/aftermarket/sai_parse.py -> sai.json) join the aftermarket list through mergeSuprajit, with their own kinds
import assert from 'node:assert';
import { mergeSuprajit } from '../lib/suprajitam.mjs';
const TY = [['Headlight visor glass', 'VISOR ?(GLASS|SCREEN)', 'first'], ['Headlight visor', 'VISOR|(HEAD ?LIGHT|HEAD ?LAMP) ?COWL', 'first'],
  ['Front fender', 'FENDER.*\\b(FR|FRT|FRONT)\\b|\\b(FR|FRT|FRONT)\\b\\.? ?FENDER'], ['Nose', '\\bNOSE|FRONT ?PANEL|PANEL,? ?FRONT'],
  ['Sprocket cover', '(SPROCKET|SPORCKET) ?(COVER|GUARD)', 'first'], ['Side cowl', 'SIDE ?COWL|COWL,? ?SIDE']];
const sai = { brand: 'SAI', ty: TY, rows: [
  { pn: 'SAI-63', nm: 'Front Fender Fit For Splendor Black', ty: 'Front fender', sec: 'Front fender', mk: '', mrp: 0, oem: [], img: '', fit: 'Splendor Black', veh: 'Splendor Black', hay: 'FRONT FENDER FIT FOR SPLENDOR BLACK' },
  { pn: 'SAI-81-BP', nm: 'Headlight Visor Fit For Splendor Plus N/M Latest Black(Purple Stk) (BP)', ty: 'Headlight visor', sec: 'Headlight visor', mk: '', mrp: 0, oem: [], img: '', fit: 'Splendor Plus N/M Latest Black(Purple Stk)', veh: '', hay: '' },
  { pn: 'S198-23', nm: 'Chain Sprocket Cover Fit For Xl-100 Self Start', ty: 'Sprocket cover', sec: 'Sprocket cover', mk: '', mrp: 0, oem: [], img: '', fit: 'Xl-100 Self Start', veh: '', hay: '' },
  { pn: 'SAI-850C', nm: 'Side Cowl (Set of 4) Fit For Phoenix 125 Ivory White', ty: 'Side cowl', sec: 'Side cowl', mk: '', mrp: 0, oem: [], img: '', fit: 'Phoenix 125 Ivory White', veh: '', hay: '' }] };
const base = { src: 'old', b: ['Lumax', 'TVS Parts'], ob: ['Hero'], ty: [['Head lamp', 'HEAD ?LAMP|HEADLIGHT|\\bH/L\\b'], ['Chain sprocket kit', 'SPROCKET|CHAIN KIT'], ['Drum plate', 'DRUM PLATE|PANEL,? ?(COMP,? ?)?(FR|RR|FRONT|REAR)\\.? ?BRAKE']],
  p: [[0, 'LX1', 'Head lamp Splendor', 'Head lamp', 900, 'Hero: Splendor', [], [], 'Head lamp', [], [], '']] };
const xref = { b: ['Hero', 'TVS'], m: [['Splendor', 'Splendor Plus'], ['XL 100', 'Phoenix 125']] };
const M = mergeSuprajit(base, sai, xref), by = Object.fromEntries(M.p.map(p => [p[1], p]));
assert.equal(M.p.length, 5); assert.ok(by.LX1, 'other brands stay'); assert.ok(M.b.includes('SAI')); assert.ok(M.p.every(p => p.length === 12));
assert.equal(by['SAI-63'][8], 'Front fender'); assert.equal(by['SAI-63'][2], 'Front Fender Fit For Splendor Black'); assert.equal(by['SAI-63'][4], 0);
assert.equal(by['SAI-81-BP'][8], 'Headlight visor', 'own kind, not Head lamp'); assert.equal(by['S198-23'][8], 'Sprocket cover');
assert.deepEqual(by['SAI-63'][9].map(([b, m]) => M.ob[b] + ' ' + m), ['Hero Splendor']);
assert.deepEqual(by['SAI-81-BP'][9].map(([b, m]) => M.ob[b] + ' ' + m).sort(), ['Hero Splendor', 'Hero Splendor Plus']);
assert.deepEqual(by['SAI-850C'][9].map(([b, m]) => M.ob[b] + ' ' + m), ['TVS Phoenix 125']);
// the kinds as the app reads an original part's name: visor before head lamp, a brake panel stays a drum plate
const ty = n => { for (const [k, x] of M.ty) if (new RegExp(x).test(n)) return k; return ''; };
assert.equal(ty('VISOR, HEADLIGHT'), 'Headlight visor'); assert.equal(ty('HEADLIGHT VISOR GLASS'), 'Headlight visor glass'); assert.equal(ty('HEAD LAMP ASSY'), 'Head lamp');
assert.equal(ty('FENDER, FRONT'), 'Front fender'); assert.equal(ty('CHAIN SPROCKET COVER'), 'Sprocket cover'); assert.equal(ty('CHAIN SPROCKET KIT'), 'Chain sprocket kit');
assert.equal(ty('PANEL, FRONT BRAKE'), 'Drum plate'); assert.equal(ty('COWL, SIDE L'), 'Side cowl');
assert.ok(M.ty.every(k => k.length === 2), 'the app gets [name, pattern] only');
// a list with no kinds of its own behaves as before
const M2 = mergeSuprajit(base, { brand: 'X', rows: [{ pn: 'X1', nm: 'Visor', sec: 'Visor', mrp: 5 }] }, xref);
assert.deepEqual(M2.ty.slice(0, 3).map(k => k[0]), ['Head lamp', 'Chain sprocket kit', 'Drum plate']);
console.log('saiam ok');
// 28i: a photo inside the uploaded zip is kept; anything else that is not a web address is dropped
const M3 = mergeSuprajit(base, { brand: 'SAI', rows: [{ pn: 'P1', nm: 'a', mrp: 0, img: 'pf:catalogues/aftermarket/sai_photos.zip:120:4000' }, { pn: 'P2', nm: 'b', mrp: 0, img: 'pf:../etc/x.zip:1:2' }] }, xref);
assert.equal(M3.p.find(p => p[1] === 'P1')[11], 'pf:catalogues/aftermarket/sai_photos.zip:120:4000'); assert.equal(M3.p.find(p => p[1] === 'P2')[11], '');
console.log('saiam photos ok');
