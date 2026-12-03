/**
 * A mechanic's wallet (3 Dec 2026). The shop's ERP keeps it: a customer who comes with a mechanic pays the MRP, and the
 * mechanic's discount goes to the mechanic's wallet, for parts at the shop counter only (never cash). The ERP sends the
 * whole wallet on every change; this app only shows it to the mechanic who signs in with that mobile.
 */
import { many, one, type Queryable } from "../db.js";
import { normalizePhone } from "../domain.js";

type Entry = { at: string; kind: "credit" | "adjust" | "use" | "release" | "owner"; title: string; amount: number; slip: string; bill: string };
type Row = { phone: string; name: string; shop: string; status: "waiting" | "verified" | "blocked"; balance: number; entries: Entry[]; updated_at: string };

/** Replaces the wallet of this mobile with what the ERP sent. */
export async function putMechanicWallet(
  db: Queryable,
  phoneInput: string,
  input: { name: string; shop: string; status: Row["status"]; balance: number; entries: Entry[] },
) {
  const phone = normalizePhone(phoneInput);
  const entries = input.entries.slice(0, 200).map((e) => ({ ...e, amount: Math.round(e.amount * 100) / 100 }));
  await many(
    db,
    `INSERT INTO mechanic_wallets (phone, name, shop, status, balance, entries, updated_at) VALUES ($1, $2, $3, $4, $5, $6::jsonb, now())
     ON CONFLICT (phone) DO UPDATE SET name = EXCLUDED.name, shop = EXCLUDED.shop, status = EXCLUDED.status, balance = EXCLUDED.balance,
       entries = EXCLUDED.entries, updated_at = now()`,
    [phone, input.name, input.shop, input.status, Math.round(input.balance * 100) / 100, JSON.stringify(entries)],
  );
  return { ok: true as const };
}

/** The signed-in customer's mechanic wallet, when the shop has one for their mobile. */
export async function getMechanicWallet(db: Queryable, customerId: string) {
  const row = await one<Row>(
    db,
    `SELECT w.phone, w.name, w.shop, w.status, w.balance, w.entries, w.updated_at
       FROM customers c JOIN mechanic_wallets w ON w.phone = c.phone WHERE c.id = $1`,
    [customerId],
  );
  if (!row) return { active: false, name: "", shop: "", status: "none" as const, balance: 0, entries: [], updatedAt: null };
  return { active: true, name: row.name, shop: row.shop, status: row.status, balance: row.balance, entries: row.entries ?? [], updatedAt: row.updated_at };
}
