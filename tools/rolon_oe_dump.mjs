// Read-only dump for the Rolon -> OE research: every chain / sprocket / chain kit line of our brand catalogues
// (with bike model, variant, figure and MRP) + Rolon's kit list and kit contents. Writes one gzip JSON to stdout.
// Run on the server from the app folder:  node rolon_oe_dump.mjs <ROLON_DIR> <CAT_DIR> > /tmp/rolon_oe_dump.json.gz
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const RD = process.argv[2], CAT = process.argv[3], rd = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const RX = /CHAIN|SPROCKET|SPROKET|SPKT|\bSPRKT/i;
const oe = {};
for (const f of fs.readdirSync(CAT).filter(f => f.endsWith('.json') && !/-dg\.json$|-app\.json$|-build\.json$|^(xref|am|am-files|more-files)\.json$/.test(f))) {
  const d = rd(path.join(CAT, f)); if (!d || !Array.isArray(d.d) || !d.vars || d.split) continue;
  const vb = d.brand || f.slice(0, -5), out = oe[vb] = oe[vb] || [];
  for (const r of d.d) {
    const ds = typeof r[6] === 'number' ? (d.desc || [])[r[6]] : r[6]; if (!RX.test(String(ds || ''))) continue;
    const vv = (r[11] || []).map(i => d.vars[i]).filter(Boolean);
    out.push({ pn: r[5], ds, qty: r[7], rem: r[8], fig: r[2], asm: d.asm ? d.asm[r[3]] : r[3], ref: r[4], vars: vv, models: [...new Set(vv.map(v => (d.vmod && d.vmod[v]) || v))], mrp: (d.mrp && d.mrp[r[5]]) || null });
  }
}
const st = rd(path.join(RD, '_state.json')) || {}, kits = rd(path.join(RD, '_kits.json')) || {};
const types = (st.types && st.types.producttype) || [], rolon = [];
for (const t of types) for (const b of (st.brands || {})[String(t.id)] || []) for (const r of (st.master || {})[t.id + '|' + b.type] || [])
  if (/KIT|CHAIN|SPROCKET/i.test(t.type)) rolon.push({ type: t.type, sub: b.type, ...Object.fromEntries(Object.entries(r).filter(([k, v]) => typeof v !== 'string' || !v.startsWith('data:'))) });
const kc = {}; for (const [k, v] of Object.entries(kits)) kc[k] = (v || []).map(o => Object.fromEntries(Object.entries(o).filter(([a, b]) => typeof b !== 'string' || !b.startsWith('data:'))));
const xref = rd(path.join(CAT, 'xref.json')) || {};
process.stdout.write(zlib.gzipSync(JSON.stringify({ at: new Date().toISOString(), oe, rolon, kits: kc, models: { b: xref.b, m: xref.m } })));
console.error('OE lines: ' + Object.entries(oe).map(([b, l]) => b + ' ' + l.length).join(', ') + '; Rolon lines: ' + rolon.length + '; kits with contents: ' + Object.keys(kc).length);
