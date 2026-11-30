import type { Config } from "../config.js";
import { createOldDb, int, istTime, num, PHONE10, phone10, sqlText, str, type OldDb, type OldRow } from "../bridge/old-db.js";
import { money } from "../domain.js";

/**
 * Counter bills: what a customer bought at the shop counter (Bike Pharma parts, no job card) under their mobile number,
 * read on demand from the workshop's old billing with the bridge's read login (only SELECT; nothing is copied or kept).
 * Only finished bills: paid, or on credit. A job card's bill is a service bill and shows with its booking instead.
 */
export function counterBillsDb(config: Config): OldDb | null {
  if (config.BRIDGE !== "on" || !config.OLD_DB_USER) return null;
  return createOldDb({
    host: config.OLD_DB_HOST,
    port: config.OLD_DB_PORT,
    user: config.OLD_DB_USER,
    password: config.OLD_DB_PASS ?? "",
    database: config.OLD_DB_BS,
    publicKey: config.OLD_DB_PUBKEY === "1",
    bin: config.MYSQL_BIN,
  });
}

export type CounterBill = {
  id: string;
  number: string;
  issuedAt: string | null;
  status: "paid" | "credit";
  items: { name: string; partNo: string | null; quantity: number; mrp: number; discount: number; amount: number }[];
  itemsTotal: number;
  itemDiscount: number;
  specialDiscount: number;
  couponDiscount: number;
  couponCode: string | null;
  walletUsed: number;
  roundOff: number;
  gstAmount: number;
  total: number;
  paidWith: { method: "cash" | "upi" | "card" | "credit"; amount: number }[];
};

const r2 = (value: number) => Math.round(value * 100) / 100;

function paidWith(bill: OldRow, total: number): CounterBill["paidWith"] {
  if (/^credit$/i.test(str(bill.status))) return [{ method: "credit", amount: total }];
  const parts = (["cash", "upi", "card"] as const)
    .map((method) => ({ method, amount: money(num(bill[method])) }))
    .filter((part) => part.amount > 0);
  if (parts.length) return parts;
  const method = str(bill.method).toLowerCase();
  return [{ method: method === "upi" || method === "card" ? method : "cash", amount: total }];
}

export async function counterBillsOf(old: OldDb, phone: string, limit = 50): Promise<CounterBill[]> {
  const mobile = phone10(phone);
  if (!mobile) return [];
  const bills = await old.select(
    "invoice",
    {
      id: "id", no: "invoice_no", status: "payment_status", date: "date", time: "time", collected: "collected_at", paid_date: "paid_date",
      tax: "total_tax", net: "net_payable", round: "round_off", wallet: "wallet_used", special: "special_discount", coupon: "coupon_discount",
      code: "coupon_code", method: "payment_method", cash: "split_cash", upi: "split_upi", card: "split_card",
    },
    `${PHONE10("customer_phone")} = ${sqlText(mobile)} AND UPPER(TRIM(payment_status)) IN ('PAID', 'CREDIT') AND COALESCE(job_card_id, 0) = 0
     AND id NOT IN (SELECT CAST(invoice_id AS UNSIGNED) FROM service_invoice WHERE invoice_id REGEXP '^[0-9]+$')
     ORDER BY id DESC LIMIT ${Math.max(1, Math.min(200, Math.trunc(limit)))}`,
  );
  if (!bills.length) return [];
  const items = await old.select(
    "invoice_items",
    { invoice: "invoice_id", product: "product_id", name: "name", qty: "qty", mrp: "goods_price", selling: "selling_price", discount: "discount", serial: "serial_no" },
    `invoice_id IN (${bills.map((bill) => sqlText(String(int(bill.id)))).join(", ")}) ORDER BY id`,
  );
  const productIds = [...new Set(items.map((item) => int(item.product)).filter((id) => id > 0))];
  const products = new Map<number, OldRow>();
  if (productIds.length) {
    for (const product of await old.select("cms_products", { id: "id", name: "name", serial: "serial_no" }, `id IN (${productIds.join(", ")})`)) {
      products.set(int(product.id), product);
    }
  }
  return bills.map((bill) => {
    const id = int(bill.id);
    const lines = items
      .filter((item) => int(item.invoice) === id && num(item.qty) > 0)
      .map((item) => {
        const product = products.get(int(item.product));
        const quantity = num(item.qty);
        const mrp = money(num(item.mrp));
        const gross = r2(mrp * quantity);
        const stored = money(num(item.selling));
        const amount = stored > 0 ? stored : money(Math.max(0, gross - num(item.discount)));
        const name = str(item.name, 120) && str(item.name) !== "NULL" ? str(item.name, 120) : str(product?.name, 120) || "Spare part";
        return { name, partNo: str(item.serial, 60) || str(product?.serial, 60) || null, quantity, mrp, discount: money(Math.max(0, gross - amount)), amount };
      });
    const itemsTotal = money(lines.reduce((sum, line) => sum + line.amount, 0));
    const specialDiscount = money(num(bill.special));
    const couponDiscount = money(num(bill.coupon));
    const walletUsed = money(num(bill.wallet));
    const before = r2(itemsTotal - specialDiscount - couponDiscount - walletUsed);
    const stored = money(num(bill.net));
    const total = stored > 0 ? stored : money(Math.max(0, Math.floor(before)));
    return {
      id: String(id),
      number: str(bill.no, 40) || `BS2627/${id}`,
      issuedAt: istTime(bill.collected) ?? istTime(`${str(bill.date)} ${str(bill.time)}`) ?? istTime(bill.date) ?? istTime(bill.paid_date),
      status: /^credit$/i.test(str(bill.status)) ? ("credit" as const) : ("paid" as const),
      items: lines,
      itemsTotal,
      itemDiscount: money(lines.reduce((sum, line) => sum + line.discount, 0)),
      specialDiscount,
      couponDiscount,
      couponCode: couponDiscount > 0 ? str(bill.code, 40) || null : null,
      walletUsed,
      roundOff: r2(total - before),
      gstAmount: money(num(bill.tax)),
      total,
      paidWith: paidWith(bill, total),
    };
  });
}
