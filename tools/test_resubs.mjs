// 29a: the RE weekly sync's EPC Superseded chain and Alternates (state.json epc_subs) reach the app's lines as New / Old / Alternate no.
// Standalone: node tools/test_resubs.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildRE } from '../lib/rebuild.mjs';
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'resubs-')), dir = path.join(T, 're'), sync = path.join(T, 'sync');
fs.mkdirSync(dir); fs.mkdirSync(path.join(sync, 'royal_enfield'), { recursive: true });
fs.writeFileSync(path.join(dir, 'm.pdf'), 'x');
fs.writeFileSync(path.join(dir, 're_build.json'), JSON.stringify({
  models: { 'CONTINENTAL GT 650 - BSIV': { file: 'm.pdf', size: 1, lists: [['PL_ABS#1', 'Anti Lock Braking System', 1]] } },
  vars: [['CONTINENTAL GT 650 - BSIV', 'V1', 'V1', [0]]],
  pl: { 'PL_ABS#1': [['1', '585027/A', 'MASTER CYLINDER ASSEMBLY - FRONT', '1'], ['4', '148053/C', 'CALIPER ASSY, REAR', '1'], ['5', '148479/A', 'ABS MODULATOR', '1']] },
  mrp: { '148053/C': 9000 } }));
fs.writeFileSync(path.join(sync, 'royal_enfield', 'state.json'), JSON.stringify({ models: {}, pl: {}, mrp: {},
  epc_subs: { at: '2026-12-19', sup: [['148053/C', 'RAB00724/A', '1', 'REAR CALIPER,ANODIZED(IND),TWINS', '2026-12-19']],
    alt: [['585027/A', '585027/C', 'MASTER CYLINDER ASSEMBLY - FRONT', '2026-12-19']] } }));
const r = buildRE(dir, 'catalogues/royal-enfield', { sync });
const rem = pn => (r.cat.d.find(x => x[5] === pn) || [])[8] || '';
ok(/New no\. RAB00724\/A/.test(rem('148053/C')), '148053/C line: New no. RAB00724/A  (' + rem('148053/C') + ')');
ok(/Alternate no\. 585027\/C/.test(rem('585027/A')), '585027/A line: Alternate no. 585027/C  (' + rem('585027/A') + ')');
ok(!/no\. /.test(rem('148479/A')), '148479/A line has no other number');
ok(r.info.epcSubs && r.info.epcSubs.sup === 1 && r.info.epcSubs.alt === 1 && r.info.epcSubs.lines === 2, 'build info counts: ' + JSON.stringify(r.info.epcSubs));
// the app's regex (public/app.html catFam / catAlt) keeps the RE revision letter, so the key is the whole number
const html = fs.readFileSync(new URL('../public/app.html', import.meta.url), 'utf8');
const src = (html.match(/rm\.matchAll\((\/\(New\|Old\) no\\\. \(.*?\)\/g)\)/) || [])[1];
ok(!!src, 'app.html catFam regex found');
const rx = eval(src), pk = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
ok([...rem('148053/C').matchAll(rx)].map(m => pk(m[2])).join() === 'RAB00724A', 'app reads RAB00724/A as RAB00724A (same key as the part)');
ok([...'Old no. 12345-KRM-000; New no. JB571234'.matchAll(rx)].map(m => m[2]).join() === '12345-KRM-000,JB571234', 'other brands read as before');
fs.rmSync(T, { recursive: true, force: true });
console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
