'use strict';
// Find Part's search in a bike, the same as Bike Pharma's Find Part (Sam 14 Dec 2026: "mechanic language me koi bhi part search karta
// hun ... V bracket search kiya to aa raha he, isme nahi aa raha ... mere ko same chahiye tha"). Bike Pharma's own search code
// (bpsearch.js, copied from its app page) runs here on the server, on the bike's own lines:
//  - its mechanics' and shop names (brake liner = brake shoe, bendix = one way clutch, shocker = cushion assy rr, T bracket = fork top
//    bridge, Hinglish names), phrases in any word order, the books' short forms (BKT = bracket, FR = front, RR = rear);
//  - its ranking: the part itself before its bolts, brackets and switches; one card per part number;
//  - close words, then parts with most of the words; the brake pad, tank, drive chain, kit and bore rules;
//  - the spelling help ("clucth cabel" = clutch cable);
//  - the garage and company names of Sam's part-names list, asked from Bike Pharma for one search (the list stays there).
const E = require('./bpsearch');

// a bike's lines as the search reads them: name words, name + section words, part number (made once per book)
const BK = new WeakMap();
function rowsOf(b) {
  let x = BK.get(b);
  if (x) return x;
  const rows = [];
  (b.secs || []).forEach((s, si) => (s.p || []).forEach((r, j) => {
    const desc = String(r[2] || ''), part = String(r[1] || ''), n = E.catNorm(desc);
    rows.push({ vb: b.vb, kind: 'd', desc, asm: String(s.n || ''), part, pk: /\s/.test(part) && !/\d/.test(part) ? '' : E.catPk(part),
      opk: '', spk: '', alt: E.catAlt(String(r[7] || '')), dhay: ' ' + n + ' ', dw: n.split(' '), hw: E.catNorm(desc + ' ' + (s.n || '')).split(' '),
      i: rows.length, si, j, nk: n.replace(/ /g, '') });
  }));
  x = { rows, vocab: new Set(rows.flatMap(r => r.dw)) };
  BK.set(b, x);
  return x;
}
const digits = s => (s.match(/\d/g) || []).length;
// a part number, as Bike Pharma reads one: digits, or one word with letters and digits that a line has exactly
function pnSearch(rows, q) {
  const pq = E.catPk(q), qw = E.catNorm(q).split(' ');
  const looks = (qw.length <= 2 || !/\s/.test(q) || qw.every(w => /\d/.test(w)) || /^\d{5}[ -][A-Z0-9]{3}[ -][A-Z0-9]{3,5}$/i.test(q))
    && (digits(pq) >= 4 || !/\s/.test(q) && pq.length >= 6 && /\d/.test(pq) && rows.some(r => r.pk === pq)) && !qw.some(w => E.CAT_PNX.test(w));
  if (!looks) return null;
  const pqS = /^[A-Z0-9]{9,}S$/.test(pq) && /\d/.test(pq) ? pq.slice(0, -1) : '';
  const inc = r => r.pk.includes(pq) || !!pqS && r.pk === pqS, ak = r => !!r.alt && r.alt.some(k => k.includes(pq)),
    m = r => inc(r) || ak(r), m2 = r => !!r.pk && r.pk.length >= 8 && pq.length > r.pk.length && pq.length - r.pk.length <= 5 && pq.startsWith(r.pk),
    rk = r => (r.pk === pq || !!pqS && r.pk === pqS ? 0 : ak(r) ? 1 : inc(r) ? 2 : 3);
  let list = rows.filter(m);
  if (!list.length) list = rows.filter(m2);
  if (!list.length) return { nopn: 1 };
  list = E.catDedupe(list.sort((a, b) => rk(a) - rk(b) || a.i - b.i));
  return { pn: 1, list };
}
// the name search (Bike Pharma's catSearch, for one bike); names: the part-names list's names of this search (no spaces)
function nameSearch(rows, vocab, q, names, out) {
  const g = E.catGroups(q, vocab);
  const [hits, fz] = E.catFind(rows, g, q);
  out.fuzzy = fz;
  let list = hits;
  if (names && names.size) {   // the garage and company names (Bike Pharma's fpAliasAdd)
    const have = new Set(hits), ex = rows.filter(r => !have.has(r) && r.desc && names.has(r.nk));
    if (ex.length) { if (!hits.length) out.fuzzy = false; out.alias = 1; list = hits.concat(ex); }
  }
  const qn = E.catNorm(q);
  // brake pads: a rubber pad of a pedal or lever, a chain pad or a pad spring is not what "disc pad" means
  const pad = E.CAT_PAD.test(qn) && !/^PADS?$/.test(qn);
  if (pad) list = list.filter(E.catPadReal);
  // a tank at the counter is the petrol tank, not the coolant, expansion, recovery or reservoir tank
  if (/(^| )(FUEL|PETROL|TANK)( |$)/.test(qn) && !/(^| )(COOLANT|COOLING|EXPANSION|RECOVERY|RESERVOIR|RADIATOR)( |$)/.test(qn)) {
    const x = /(^| )(CAP|LID|TANK)( |$)/.test(qn) && !/(^| )INJECTOR( |$)/.test(qn) ? /^(COOLANT|COOLING|EXPANSION|RECOVERY|RESERVOIR|RADIATOR|INJECTOR)$/ : /^(COOLANT|COOLING|EXPANSION|RECOVERY|RESERVOIR|RADIATOR)$/;
    const t = list.filter(r => !r.dw.some(w => x.test(w)));
    if (t.length) list = t;
  }
  // the drive chain is not the cam chain
  const dch = /(^| )(DRIVE CHAIN|CHAIN DRIVE)( |$)/.test(qn);
  if (dch) { list = list.filter(r => !r.hw.some(x => E.CAT_ENGW.has(x))); list = list.filter(r => E.catKitRank(r) === 0).concat(list.filter(r => E.catKitRank(r) !== 0)); }
  const none = !list.length && !out.nopn;
  if (!out.nopn && E.catKitQ(qn) && !list.some(E.catKitRow)) { const kp = E.catKitParts(rows); if (kp.length) { list = kp; out.fuzzy = true; out.kit = 1; } }
  if (none && !list.length && E.CAT_PAD.test(qn) && E.catDrum(rows)) out.drum = 'drum';
  if (none && !list.length && E.CAT_SHOE.test(qn) && E.catDisc(rows)) out.drum = 'disc';
  if (!list.length && !out.drum && !out.nopn && (dch || E.catKitQ(qn)) && E.catBelt(rows)) out.drum = 'belt';
  if (none && !list.length && !out.drum) { list = E.catPartial(rows, g); if (pad) list = list.filter(E.catPadReal); if (list.length) { out.fuzzy = true; out.partial = true; } }
  if (!list.length && out.nopn) out.drum = 'pn';
  if (!list.length) out.fuzzy = false;
  // a search with KIT shows only kits, when there are any
  if (!out.kit && /(^| )KITS?( |$)/.test(qn)) { const kt = list.filter(r => r.dw.some(w => /^KITS?$/.test(w)) || /^K\d{5}[A-Z]{3}/.test(r.pk || '')); if (kt.length) list = kt; }
  // a bore kit is the engine's cylinder, never a brake master cylinder or a fork cylinder
  if (/(^| )BORE( |$)/.test(qn)) list = list.filter(r => !r.dw.some(w => /^(MASTER|FORK|BRAKE|CALIPER|CLUTCH)$/.test(w)));
  return E.catDedupe(list);
}
function once(rows, vocab, q, names) {
  const out = {};
  const p = pnSearch(rows, q);
  if (p && p.pn) return { ...out, pn: 1, list: p.list };
  if (p && p.nopn) out.nopn = 1;
  out.list = nameSearch(rows, vocab, q, names, out);
  return out;
}
// b: the book (server/findpart.js book()); names: a Set of the part-names list's names for q (catNorm, no spaces), or null.
// Answers the lines in order as [section no., line no.], and what the screen says about them.
function search(b, q, names) {
  q = String(q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const { rows, vocab } = rowsOf(b);
  if (!q || !rows.length) return { q, total: 0, hits: [] };
  const { c, spell } = run(rows, vocab, q, names, rows, b.vb);
  const list = c.list || [];
  // a part number: the stock box looks for it, and for the old, new and alternate numbers of the first parts found (Bike Pharma's pnQ)
  const isPn = E.fpIsPn(q), keys = [];
  if (isPn) for (const r of list.slice(0, 5)) for (const v of [r.pk, r.opk, r.spk, ...(r.alt || [])]) if (v && v.length >= 5) keys.push(v);
  return { q, total: list.length, hits: list.slice(0, 150).map(r => [r.si, r.j]), pn: c.pn ? 1 : 0, fuzzy: c.fuzzy ? 1 : 0, partial: c.partial ? 1 : 0,
    kit: c.kit || 0, alias: c.alias ? 1 : 0, drum: c.drum || '', spell, isPn, keys };
}
// Bike Pharma's catSearch on these lines (one bike's, or every catalogue's lines a search can match: server/findpart.js catAll);
// spRows + vb: the lines whose words make the spelling list (the bike's own lines, or every part name of every catalogue)
function run(rows, vocab, q, names, spRows, vb) {
  E.bsRows(spRows, vb);
  let c = once(rows, vocab, q, names), spell = null;
  // nothing, or only a guess: the words spelt as the catalogue spells them ("clucth cabel" = clutch cable)
  if (!c.pn && (!c.list.length || c.fuzzy || E.catSpTypo(q, vb))) {
    const sp = E.catSpell(q, vb);
    if (sp.fix.length) {
      let fb = null;
      for (const q2 of sp.alts) {
        const c2 = once(rows, vocab, q2, names);
        if (!c2.list.length) continue;
        const w2 = q2.split(' '), fx = sp.fix.map(([a]) => a);
        const fix = q.split(' ').map((t, i) => [E.catNorm(t), String(w2[i] || '').toUpperCase()]).filter(([a, x]) => a !== x && fx.includes(a));
        const R = { ...c2, list: c.list.length && !c.fuzzy ? c2.list.concat(c.list.filter(r => !c2.list.includes(r))) : c2.list };
        if (!c2.fuzzy) { c = R; spell = { q: q2, fix }; fb = null; break; }
        if (!fb && !c.list.length) fb = { R, spell: { q: q2, fix } };
      }
      if (fb) { c = fb.R; spell = fb.spell; }
    }
  }
  return { c, spell };
}
// the part-names list's answer (names of one search, per brand) -> the keys the lines are matched by
const nameKeys = l => new Set([...(l || [])].map(n => E.catNorm(n).replace(/ /g, '')).filter(Boolean));

// "In our stock list" (Bike Pharma's stock box over its results: m2ShopOk + fpMatch, the same rules). A name: our items made for
// this bike (or for many bikes) with every word of the search, one-letter words left out ("V bracket" = bracket). Each word of 4
// letters or more starts a word of the item's name, number or brand, or a mechanics' name for it does (bracket = BKT); every word
// also passes the shop's spellings (break = brake) or is a letter or two off. A part number: our items with that number (with or
// without Hero's last S) or with the old, new or alternate number of the first parts found, whatever bike they are for.
// items: { bike: [{ id, n, sn, bc, b, st, rack, mrp, fit: 2 this bike | 1 many bikes }], byKey: number -> our items, fit: item -> the
// same shape (fit 0: another bike) }; keys: search().keys.
// a word of the item that starts the searched word: the whole word, its plural, or a word split in two that the item also has
// (headlight = HEAD LIGHT). Bike Pharma takes any such start (bendix = BEND PIPE); the ERP leaves that one out.
const front = (w, t, toks) => { if (t.length < 4 || !w.startsWith(t)) return false; const r = w.slice(t.length); return !r || /^e?s$/.test(r) || r.length >= 3 && toks.some(u => u.startsWith(r)); };
function shopWordOk(w, hay, toks) {   // Bike Pharma's fpWordOk
  if (hay.includes(w)) return true;
  if (w.length < 4) return toks.some(t => t.startsWith(w));
  const m = w.length > 6 ? 2 : 1;
  return toks.some(t => E.dlev(w, t.slice(0, Math.max(w.length, Math.min(t.length, w.length + 1))), m) <= m || front(w, t, toks));
}
function shop(items, q, isPn, keys) { return shopAll(items, q, isPn, keys).slice(0, 6); }
function shopAll(items, q, isPn, keys) {
  q = String(q || '').replace(/\s+/g, ' ').trim();
  let hit;
  if (isPn) {
    const k = E.catPk(q), K = new Set([k, k.replace(/S$/, ''), k + 'S']);
    for (const v of keys || []) { K.add(v); K.add(v + 'S'); }
    const seen = new Set();
    hit = [];
    for (const key of K) for (const p of items.byKey.get(key) || []) if (!seen.has(p.id)) { seen.add(p.id); hit.push(items.fit(p)); }
  } else {
    const sq = q.replace(/(^|\s)[A-Za-z0-9](?=\s|$)/g, ' ').trim();
    const words = sq.toLowerCase().split(/\s+/).filter(Boolean).map(w => E.FP_SYN[w] || w);
    const long = sq.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length >= 4);
    if (!words.length) return [];
    hit = items.bike.filter(x => {
      const hay = `${x.n} ${x.sn} ${x.bc} ${x.b}`.toLowerCase(), toks = hay.split(/[^a-z0-9]+/).filter(Boolean);
      const has = w => toks.some(t => t.startsWith(w) || front(w, t, toks));
      return long.every(w => has(w) || (E.CAT_WORDS[w.toUpperCase()] || []).some(al => al.toLowerCase().split(' ').filter(y => /^[a-z0-9]+$/.test(y)).every(has)))
        && words.every(w => shopWordOk(w, hay, toks));
    });
  }
  // the item made for this bike first, then what is in stock (Bike Pharma lists its products in their own order)
  return hit.sort((a, b) => b.fit - a.fit || (b.st > 0) - (a.st > 0) || a.n.localeCompare(b.n));
}

module.exports = { search, run, nameKeys, shop, shopAll, _: { rowsOf, pnSearch, nameSearch, once, E } };
