#!/usr/bin/env node
// Copies Bike Pharma's Find Part search out of its app page into server/bpsearch.js, so the ERP's Find Part searches a bike
// exactly as Bike Pharma's does (Sam 14 Dec 2026: "mechanic language me search karta hun ... V bracket ... wahan aa raha he,
// isme nahi aa raha ... mere ko same chahiye tha"). It copies, unchanged: the mechanics' and shop words (CAT_WORDS, FP_SYN),
// the search (word groups, scoring, close words, partial matches, one card per part number, the pad / kit / brake rules)
// and the spelling help. Run it again after Bike Pharma's search changes:
//   git show origin/website:public/app.html > /tmp/bp-app.html
//   node tools/bpsearch-copy.js /tmp/bp-app.html
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const src = process.argv[2];
if (!src) { console.error('Usage: node tools/bpsearch-copy.js <Bike Pharma public/app.html>'); process.exit(2); }
const L = fs.readFileSync(src, 'utf8').split('\n');
// the line that starts with this text (exactly one)
const at = (start, from) => {
  const hits = [];
  L.forEach((l, i) => { if (i >= (from || 0) && l.startsWith(start)) hits.push(i); });
  if (hits.length !== 1) throw new Error(`"${start}" is on ${hits.length} lines of the page, not one`);
  return hits[0];
};
const one = start => { const i = at(start); return [i, i]; };
const block = (a, b) => { const i = at(a); return [i, at(b, i)]; };
// the end of a function: the first line after its start that has this text
const upTo = (start, text) => { const i = at(start); for (let j = i; j < L.length; j++) if (L[j].includes(text)) return [i, j]; throw new Error(`no end for "${start}"`); };
const parts = [
  one('const FP_SYN='),                            // spelling of shop words (break = brake, cluch = clutch, wire = cable)
  one('const catPk='),                             // a part number without - / and spaces
  block('const CAT_WORDS=', 'const catNorm='),     // the mechanics' and shop names, the words no part has, the generic words
  one('const catAlt='),                            // old and alternate numbers in a line's remarks
  block('const catSing=', 'const catBelt='),       // the search: word groups, scoring, close words, partial matches, kits, belts
  one('const catKitParts='),
  block('const CAT_BRK=', 'const catDrum='),       // drum brakes only / disc brakes only
  one('const CAT_PNX='),                           // a size or count with these words is a part name, not a part number
  one('const fpIsPn='),                            // a search that is a part number (the stock box then finds by that number only)
  upTo('function dlev(', 'return {q:alts[0],fix,alts:'),   // the spelling help
];
const code = parts.map(([a, b]) => L.slice(a, b + 1).join('\n')).join('\n');
const head = `// COPIED from Bike Pharma's app page (public/app.html, branch website) by tools/bpsearch-copy.js on ${new Date().toISOString().slice(0, 10)}:
// its Find Part search, unchanged. Do not edit here: change it in Bike Pharma's page and copy it again (the tool says how).
// The ERP's side is the end of this file and server/fpsearch.js.
/* eslint-disable */
`;
const tail = `
/* ---------------- the ERP's side (not Bike Pharma's code) ----------------
   The search runs on one bike's lines at a time (server/fpsearch.js gives them); the spelling list is kept per bike. */
let BS_ROWS=[];const BS_SPD=new WeakMap();
const catRows=()=>BS_ROWS,catSplitE=()=>[],catSplitW=()=>({dw:[],aw:[]}),catVocab=()=>new Set(catRows().flatMap(r=>r.dw));
function bsRows(rows,vb){if(BS_ROWS===rows)return;if(CAT_SPD&&BS_ROWS.length)BS_SPD.set(BS_ROWS,CAT_SPD);BS_ROWS=rows;const d=BS_SPD.get(rows);CAT_SPD=d||null;CAT_SPK=d?vb+'|'+rows.length:'';}
module.exports={bsRows,catPk,catNorm,catAlt,catGroups,catFind,catPartial,catDedupe,catPadReal,catKitQ,catKitRow,catKitRank,catKitParts,catBelt,catDrum,catDisc,
  catSpell,catSpTypo,catW,dlev,fpIsPn,CAT_PAD,CAT_SHOE,CAT_ENGW,CAT_PNX,CAT_WORDS,FP_SYN};
`;
const out = path.join(__dirname, '..', 'server', 'bpsearch.js');
fs.writeFileSync(out, head + code + '\n' + tail);
// it must load and know its words
delete require.cache[require.resolve(out)];
const E = require(out);
const n = Object.keys(E.CAT_WORDS).length;
if (n < 500 || typeof E.catGroups !== 'function' || typeof E.catSpell !== 'function' || typeof E.fpIsPn !== 'function') throw new Error('the copy is not complete');
console.log(`server/bpsearch.js: ${parts.reduce((s, [a, b]) => s + b - a + 1, 0)} lines of Bike Pharma's page, ${n} mechanics' and shop names`);
