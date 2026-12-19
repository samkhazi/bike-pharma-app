// server/transfers.js — the branch transfers Davanagere (DVG) ⇄ Ranebennur (RNR).
// Sam 19 Dec 2026, 6:36 PM IST: "जो ट्रांसफ़र है ना ... उसमें जो पुराना डेटा था उसमें बहुत सारा डेटा था एक्चुअली, तो वो सारा डेटा नहीं
// लिया है ट्रांसफ़र का ... ट्रांसफ़र है ना, वो सानिया के अंदर भी दिखना है, सानिया भी ट्रांसफ़र कर सकती है ... रिकॉर्ड सारे ट्रांसफ़र
// दिखना है ... जो लाइन आइटम्स है वो पूरा शो नहीं हो रहा है".
// While the Bike Surgeon parts list is the billing's, its transfers are the billing's own table stock_transfers (the one the
// old Stock Transfer page writes): every record of it shows here, day by day with every line (in from Ranebennur, out to
// Ranebennur), the month's sums, and a search over all of them. A new transfer goes into the same table and changes the stock
// the way the old page did (in: stock + n; out: stock − n, never below 0), in one MySQL transaction, with the stock login. A
// part that is not in the list is added first in Add inventory (stock 0), so a part is never added twice.
// Who: every Inventory login sees them (not a login kept to The Moto Lab); Saniya, the manager and the owner make them.
// Before the link (a parts list kept here), the transfers stay in Inventory's own table, as before.
'use strict';
const db = require('./db');
const C = require('./clock');
const billing = require('./billing');
const SW = require('./stockwrite');
const inv = require('./inv');
const mladd = require('./mladd');

const fail = (status, msg) => { throw Object.assign(new Error(msg), { status }); };
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const txt = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s));
const isMonth = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || ''));
const { q } = SW._;
const STORE = 'BS';
const live = () => billing.live(STORE);
const may = me => mladd.may(me, STORE);
const monthEnd = m => { const [y, mo] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`; };
const jrows = out => String(out || '').split('\n').map(s => s.trim()).filter(Boolean).map(s => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean);
// a word for LIKE: ! % _ are written as themselves (ESCAPE '!')
const like = s => q(`%${String(s).replace(/[!%_]/g, c => '!' + c)}%`);
const DIRS = { in: 'rnr_to_dvg', out: 'dvg_to_rnr' };   // the billing's words
const dirOf = d => (/rnr.?(to.?)?dvg/i.test(d) ? 'in' : 'out');

// ---------------- reading ---------------------------------------------------------------------------------------------
const COLS = (day, at) => `JSON_OBJECT('id', id, 'dir', direction, 'p', product_id, 'n', item_name, 'sn', serial_no, 'h', hsn_code, 'mrp', mrp,
  'mg', margin_percent, 'pr', profit_amount, 'q', quantity, 'b', stock_before, 'a', stock_after, 'new', is_new_item, 'd', ${day}, 'by', created_by_name,
  'note', notes, 'at', ${at})`;
// DATE_FORMAT keeps the date and time short; a server without it gets the plain columns
const TRY = [[`DATE_FORMAT(transfer_date, '%Y-%m-%d')`, `DATE_FORMAT(created_at, '%Y-%m-%d %H:%i')`], ['transfer_date', 'created_at']];
async function read(sql) {
  let err = null;
  for (const [d, a] of TRY) { try { return jrows(await billing.run(STORE, sql(COLS(d, a), d))); } catch (e) { err = e; } }
  throw err;
}
function linkParts(rows) {
  const ids = [...new Set(rows.map(r => Number(r.p)).filter(n => n > 0))];
  const map = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const part = ids.slice(i, i + 500);
    for (const x of db.all(`SELECT id, old_id FROM parts WHERE store = ? AND old_id IN (${part.map(() => '?').join(',')})`, STORE, ...part)) map.set(Number(x.old_id), x.id);
  }
  return rows.map(r => ({ id: Number(r.id), no: `#${r.id}`, dir: dirOf(r.dir), part: map.get(Number(r.p)) || null, name: String(r.n || ''), pno: String(r.sn || ''), hsn: String(r.h || ''),
    mrp: r2(r.mrp), margin: r2(r.mg), profit: r2(r.pr), qty: Number(r.q) || 0, before: Number(r.b) || 0, after: Number(r.a) || 0, isNew: Number(r.new) === 1,
    day: String(r.d || '').slice(0, 10), by: String(r.by || ''), note: String(r.note || ''), at: String(r.at || '').slice(0, 16) }));
}
// Inventory's own table (a parts list kept here, before the link)
const own = r => ({ id: r.id, no: r.no, dir: r.dir === 'rnr-dvg' ? 'in' : 'out', part: r.part, name: r.name, pno: r.pno, hsn: r.hsn, mrp: r.mrp, margin: r.margin, profit: r.profit,
  qty: r.qty, before: r.before, after: r.after, isNew: !!r.new_item, day: r.day, by: r.by, note: r.note, at: String(r.at || '').slice(0, 16) });

async function list(me, o = {}) {
  const day = isDay(o.day) ? o.day : C.ymd(C.now());
  const month = isMonth(o.month) ? o.month : day.slice(0, 7);
  const from = `${month}-01`, to = monthEnd(month);
  const word = txt(o.q, 60);
  const base = { live: live(), can: may(me), day, month, q: word };
  if (!base.live) {
    const w = word ? ` AND (name LIKE ? OR pno LIKE ?)` : '', wa = word ? [`%${word}%`, `%${word}%`] : [];
    const rows = word ? db.all(`SELECT * FROM transfers WHERE 1 = 1${w} ORDER BY day DESC, id DESC LIMIT 500`, ...wa) : db.all('SELECT * FROM transfers WHERE day = ? ORDER BY id DESC', day);
    const g = db.all('SELECT day d, dir, count(*) n, sum(qty) q, sum(mrp * qty) v FROM transfers WHERE day >= ? AND day <= ? GROUP BY day, dir', from, to);
    const t = db.one('SELECT count(*) n, min(day) first, max(day) last FROM transfers');
    return { ...base, ...sums(g.map(x => ({ ...x, dir: x.dir === 'rnr-dvg' ? 'in' : 'out' }))), rows: rows.map(own), total: { n: t.n, first: t.first || '', last: t.last || '' } };
  }
  const [rows, g, t] = await Promise.all([
    word ? read((c) => `SELECT ${c} FROM \`stock_transfers\` WHERE (item_name LIKE ${like(word)} ESCAPE '!' OR serial_no LIKE ${like(word)} ESCAPE '!') ORDER BY transfer_date DESC, id DESC LIMIT 500`)
      : read((c) => `SELECT ${c} FROM \`stock_transfers\` WHERE transfer_date = ${q(day)} ORDER BY id DESC LIMIT 3000`),
    read((c, d) => `SELECT JSON_OBJECT('d', ${d}, 'dir', direction, 'n', COUNT(*), 'q', SUM(quantity), 'v', SUM(mrp * quantity)) FROM \`stock_transfers\` WHERE transfer_date BETWEEN ${q(from)} AND ${q(to)} GROUP BY transfer_date, direction`),
    read((c, d) => `SELECT JSON_OBJECT('n', COUNT(*), 'first', MIN(${d}), 'last', MAX(${d})) FROM \`stock_transfers\``),
  ]).catch(e => fail(503, /doesn't exist|1146/i.test(e.message) ? 'No transfer has been made in the parts list yet.' : `The transfers could not be read just now (${String(e.message).slice(0, 120)}). Try again in a minute.`));
  const tt = t[0] || {};
  return { ...base, ...sums(g.map(x => ({ d: String(x.d || '').slice(0, 10), dir: dirOf(x.dir), n: Number(x.n) || 0, q: Number(x.q) || 0, v: Number(x.v) || 0 }))),
    rows: linkParts(rows), total: { n: Number(tt.n) || 0, first: String(tt.first || '').slice(0, 10), last: String(tt.last || '').slice(0, 10) } };
}
// the month's sums by direction, and each day's lines (the day strip)
function sums(g) {
  const m = { in: { n: 0, q: 0, v: 0 }, out: { n: 0, q: 0, v: 0 } }, days = new Map();
  for (const x of g) {
    const k = x.dir === 'in' ? 'in' : 'out';
    m[k].n += Number(x.n) || 0; m[k].q += Number(x.q) || 0; m[k].v = r2(m[k].v + (Number(x.v) || 0));
    const d = days.get(x.d) || { d: x.d, in: 0, out: 0 }; d[k] += Number(x.n) || 0; days.set(x.d, d);
  }
  return { sums: m, days: [...days.values()].sort((a, b) => (a.d < b.d ? 1 : -1)) };
}

// ---------------- a new transfer ----------------------------------------------------------------------------------------
const busy = new Set();
async function make(me, b) {
  if (!may(me)) fail(403, 'Only Saniya, the manager or the owner make a transfer.');
  if (!live()) return inv.transfer(me, b);   // a parts list kept here: Inventory's own way
  const dir = b.dir === 'rnr-dvg' ? 'in' : b.dir === 'dvg-rnr' ? 'out' : fail(400, 'Pick the direction: Davanagere → Ranebennur or Ranebennur → Davanagere.');
  const t = String(b.qty ?? '').trim(), qty = Number(t);
  if (!/^[0-9]+$/.test(t) || qty < 1 || qty > 9999) fail(400, 'How many pieces? Whole pieces, 1 or more.');
  const today = C.ymd(C.now()), day = isDay(b.day) ? b.day : today;
  if (day > today) fail(400, 'The transfer date is in the future.');
  const margin = b.margin == null || String(b.margin).trim() === '' ? 0 : r2(b.margin);
  if (!(margin >= 0 && margin <= 90)) fail(400, 'Margin must be 0 to 90 %.');
  const note = txt(b.note, 200);
  if (!b.part) fail(400, dir === 'out' ? 'Pick the part that goes to Ranebennur.' : 'Pick the part. Not in the list? Add it first in Add inventory (stock 0), then make the transfer.');
  const p = inv.partRow(b.part);
  if (p.store !== STORE || !p.active) fail(400, 'Branch transfers are for Bike Surgeon parts in the list.');
  if (p.old_id == null) fail(409, `${p.name} is not in the parts list yet. Wait a minute and try again.`);
  const name = SW.NAMES[STORE];
  if (!SW.isOn(STORE)) fail(409, `Writing into the ${name} is off (Settings > Purchase bills into the parts list), or the owner has not run  bash /root/bs-erp-update.sh stock  yet. Nothing was saved.`);
  const key = `tr:${p.id}`;
  if (busy.has(key)) fail(409, 'A transfer of this part is being saved just now.');
  busy.add(key);
  try {
    const prod = Number(p.old_id), have = await SW._.cols(STORE);
    if (!have.has('stock')) fail(409, `The ${name} has no stock column. Nothing was saved.`);
    const o = (await SW._.rows(STORE, [prod], have)).get(prod);
    if (!o) fail(409, `${p.name} is not in the ${name} any more.`);
    const raw = o.st == null ? '' : String(o.st).trim();
    if (raw !== '' && !/^-?[0-9]+$/.test(raw)) fail(409, `The ${name} has "${raw.slice(0, 20)}" as the stock of ${p.name}: not a number. Ganesh or the owner corrects it first.`);
    const before = raw === '' ? 0 : Number(raw);
    const after = dir === 'in' ? before + qty : Math.max(0, before - qty);   // the old page's way: never below 0
    const mrp = Number(b.mrp) > 0 ? r2(b.mrp) : r2(p.mrp), profit = r2(mrp * margin / 100);
    const guard = raw === '' ? " AND (`stock` IS NULL OR TRIM(`stock`) = '')" : ` AND TRIM(\`stock\`) = ${q(raw)}`;
    const sql = ['START TRANSACTION;'];
    if (after !== before) sql.push(`UPDATE \`cms_products\` SET \`stock\` = ${q(String(after))} WHERE id = ${prod}${guard};`,
      // the row must have changed (still there, its stock still the one read): else nothing is saved
      'INSERT INTO `cms_products` (`id`) SELECT MIN(`id`) FROM `cms_products` HAVING ROW_COUNT() <> 1;');
    sql.push('INSERT INTO `stock_transfers` (`direction`, `product_id`, `item_name`, `serial_no`, `hsn_code`, `mrp`, `margin_percent`, `profit_amount`, `quantity`, ' +
      '`stock_before`, `stock_after`, `is_new_item`, `transfer_date`, `created_by_id`, `created_by_name`, `notes`) VALUES ' +
      `(${q(DIRS[dir])}, ${prod}, ${q(txt(o.n || p.name, 255))}, ${q(txt(o.sn ?? p.pno, 100))}, ${q(txt(o.hsn ?? p.hsn, 30))}, ${mrp}, ${margin}, ${profit}, ${qty}, ${before}, ${after}, 0, ${q(day)}, 0, ${q(txt(me.name || 'Staff', 100))}, ${q(note)});`,
      'SELECT LAST_INSERT_ID();', 'COMMIT;');
    let out;
    try { out = await SW._.run(STORE, sql.join('\n')); }
    catch (e) {
      if (e.killed) fail(409, `The ${name} did not answer in time. Look at the transfers of today and the stock of ${p.name} before you try again.`);
      if (/command denied/i.test(e.message)) fail(409, 'The stock login may not write transfers yet: the owner runs  bash /root/bs-erp-update.sh stock  once. Nothing was saved.');
      if (/duplicate entry/i.test(e.message)) fail(409, `The stock of ${p.name} changed in the ${name} just now. Open the transfer again and save again.`);
      if (/doesn't exist|1146/i.test(e.message)) fail(409, `The ${name} has no transfers table yet. Nothing was saved.`);
      throw e;
    }
    const id = Number(String(out || '').trim().split('\n').pop()) || 0;
    const words = dir === 'in' ? 'Transfer from RNR' : 'Transfer to RNR';
    db.run('INSERT INTO stock_writes (at, who, bill, line, store, prod, pno, name, what, old, new) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      inv.stamp(), me.name || '', null, null, STORE, prod, p.pno, p.name, words, String(before), `${after} (${dir === 'in' ? '+' : '−'}${qty}) · #${id}${note ? ' · ' + note : ''}`.slice(0, 400));
    inv.audit(me, 'transfer', `#${id} ${dir === 'in' ? 'rnr-dvg' : 'dvg-rnr'} ${p.pno} ×${qty} · stock ${before} → ${after}`);
    inv.queue('accounts', '/api/import/transfers', { transfers: [{ no: `#${id}`, date: C.dmy(C.parse(day)), at: inv.stamp(), dir: dir === 'in' ? 'rnr-dvg' : 'dvg-rnr', part: p.name, pno: p.pno, qty, mrp, by: me.name,
      via: 'Bike Surgeon inventory', st: dir === 'in' ? 'received' : 'sent', ...(dir === 'in' ? { gotQty: qty, gotBy: me.name, got: inv.stamp() } : {}) }] }, `bs-tr-${id}`);
    await billing.pull(true).catch(() => null);   // the parts list shows the new stock now
    const short = dir === 'out' && before < qty ? ` Only ${before} were in stock here: it is 0 now.` : '';
    return { id, day, msg: `#${id}: ${qty} × ${p.name} ${dir === 'in' ? 'came from Ranebennur' : 'went to Ranebennur'}. Stock ${before} → ${after}.${short}` };
  } finally { busy.delete(key); }
}

// the sheet (Reports & sheets > Transfers, the Transfers page's Download): a month, or every transfer
async function sheet(me, o = {}) {
  const m = isMonth(o.month) ? o.month : '';
  if (!live()) return inv.listTransfers(m ? { from: `${m}-01`, to: monthEnd(m) } : {}, me).map(own).reverse();
  const w = m ? ` WHERE transfer_date BETWEEN ${q(`${m}-01`)} AND ${q(monthEnd(m))}` : '';
  return linkParts(await read(c => `SELECT ${c} FROM \`stock_transfers\`${w} ORDER BY transfer_date, id LIMIT 200000`));
}

module.exports = { list, make, sheet };
