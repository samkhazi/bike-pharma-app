/** The root word "appdelete" (Sam 1 Dec): a test booking out of the app for good, never one with money tied to it. Uses schema bs_del. */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createPool, one } from "../src/db.js";
import { BACKEND_ROOT, migrate, seed } from "../src/migrations.js";
import { createProviders } from "../src/providers.js";
import { customerJobCards, deleteJobCard, DeleteRefused } from "../src/services/delete-booking.js";

const SCHEMA = "bs_del";
const env = {
  ...process.env,
  NODE_ENV: "test",
  BIKE_PHOTOS: "off",
  DB_SCHEMA: SCHEMA,
  JWT_SECRET: "delete-secret-delete-secret-delete-12",
  OTP_PROVIDER: "console",
  OTP_DEV_CODE: "4719",
  PUBLIC_BASE_URL: "http://api.test",
  OLD_DB_WRITE: "off",
  BRIDGE: "off",
};
const config = loadConfig(env);
const db = createPool(config);
const app = createApp({ db, config, providers: createProviders(config) });
const run = promisify(execFile);

type Json = Record<string, any>;
async function call(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, data: (text ? JSON.parse(text) : {}) as Json };
}
const slot = (hour: number, days: number) => {
  const d = new Date(Date.now() + days * 86400000);
  d.setUTCHours(hour - 5, 30, 0, 0);
  return d.toISOString();
};
const count = async (sql: string, params: unknown[]) => Number((await one<{ n: string }>(db, sql, params))?.n ?? 0);
/** The root word's own script, as update.sh runs it (here through tsx). */
async function script(...args: string[]) {
  try {
    const out = await run(process.execPath, ["--import", "tsx", join(BACKEND_ROOT, "scripts", "booking-delete.ts"), ...args], { env, cwd: BACKEND_ROOT });
    return { code: 0, out: out.stdout + out.stderr };
  } catch (error) {
    const e = error as { code?: number; stdout?: string; stderr?: string };
    return { code: e.code ?? 1, out: (e.stdout ?? "") + (e.stderr ?? "") };
  }
}

before(async () => {
  await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await migrate(db, SCHEMA, () => {});
  await seed(db, SCHEMA, ["reference"], () => {});
});
after(async () => {
  await db.end();
});

const PHONE = "9100000071";
let token = "";
let vehicleId = "";

test("a booking goes out of the app with what belongs only to it; the customer and the bike stay", async () => {
  await call("POST", "/v1/auth/otp/request", undefined, { phone: PHONE });
  const auth = await call("POST", "/v1/auth/otp/verify", undefined, { phone: PHONE, code: "4719" });
  assert.equal(auth.status, 200, JSON.stringify(auth.data));
  token = auth.data.accessToken;
  const bike = await call("POST", "/v1/vehicles", token, { registrationNumber: "KA01DE0071", make: "Bajaj", model: "Pulsar 150", bodyType: "commuter" });
  assert.equal(bike.status, 201, JSON.stringify(bike.data));
  vehicleId = bike.data.id;
  const booked = await call("POST", "/v1/bookings", token, { vehicleId, serviceIds: ["general"], mode: "visit", slotStart: slot(11, 1), slotEnd: slot(12, 1) });
  assert.equal(booked.status, 201, JSON.stringify(booked.data));
  const id = booked.data.id as string;
  // what the bridge and the old booking list add to an app booking
  await db.query("INSERT INTO bridge_booking_requests (job_card_id, old_booking_id, sent_at) VALUES ($1, 501, now())", [id]);
  await db.query("INSERT INTO external_references (entity_type, entity_id, system, external_id) VALUES ('job_card', $1, 'old_bs', '7001')", [id]);
  await db.query("INSERT INTO integration_events (event_type, entity_type, entity_id, payload) VALUES ('job_card.updated', 'job_card', $1, '{}')", [id]);
  const customerId = (await one<{ customer_id: string }>(db, "SELECT customer_id FROM job_cards WHERE id = $1", [id]))!.customer_id;
  await db.query("INSERT INTO notifications (customer_id, job_card_id, kind, title, body) VALUES ($1, $2, 'update', 'Checked in', 'test')", [customerId, id]);

  const list = await customerJobCards(db, PHONE);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, id);
  assert.equal(list[0].old_booking, 501);
  assert.equal(list[0].old_job_card, "7001");

  const done = await deleteJobCard(db, id);
  assert.equal(done.oldBooking, 501);
  assert.ok(done.notifications >= 1);
  for (const [sql, what] of [
    ["SELECT count(*) AS n FROM job_cards WHERE id = $1", "job card"],
    ["SELECT count(*) AS n FROM job_card_services WHERE job_card_id = $1", "services"],
    ["SELECT count(*) AS n FROM job_card_status_history WHERE job_card_id = $1", "history"],
    ["SELECT count(*) AS n FROM notifications WHERE job_card_id = $1", "notifications"],
    ["SELECT count(*) AS n FROM bridge_booking_requests WHERE job_card_id = $1", "old booking link"],
    ["SELECT count(*) AS n FROM external_references WHERE entity_type = 'job_card' AND entity_id = $1::text", "old job card link"],
    ["SELECT count(*) AS n FROM integration_events WHERE entity_type = 'job_card' AND entity_id = $1::text", "events"],
  ] as const) assert.equal(await count(sql, [id]), 0, `${what} left`);
  assert.equal(await count("SELECT count(*) AS n FROM customers WHERE id = $1", [customerId]), 1, "the customer stays");
  assert.equal(await count("SELECT count(*) AS n FROM vehicles WHERE id = $1", [vehicleId]), 1, "the bike stays");
  // the bike can be booked again (one open job card per bike)
  const again = await call("POST", "/v1/bookings", token, { vehicleId, serviceIds: ["general"], mode: "visit", slotStart: slot(13, 1), slotEnd: slot(14, 1) });
  assert.equal(again.status, 201, JSON.stringify(again.data));
  const mine = await call("GET", "/v1/bookings", token);
  assert.ok(!JSON.stringify(mine.data).includes(id), "the deleted booking is not in the customer's list");
});

test("a job card with a bill or wallet money is never deleted", async () => {
  const [open] = await customerJobCards(db, PHONE);
  const customerId = (await one<{ customer_id: string }>(db, "SELECT customer_id FROM job_cards WHERE id = $1", [open.id]))!.customer_id;
  await db.query(
    `INSERT INTO invoices (number, job_card_id, customer_id, subtotal, taxable_amount, gst_rate, gst_amount, total)
     VALUES ('INV-DEL-1', $1, $2, 100, 100, 0.18, 18, 118)`,
    [open.id, customerId],
  );
  await assert.rejects(deleteJobCard(db, open.id), (error: unknown) => error instanceof DeleteRefused && /has a bill/.test((error as Error).message));
  assert.equal(await count("SELECT count(*) AS n FROM job_cards WHERE id = $1", [open.id]), 1, "kept");
  await db.query("DELETE FROM invoices WHERE job_card_id = $1", [open.id]);
  await db.query("INSERT INTO wallet_transactions (customer_id, job_card_id, kind, amount, title) VALUES ($1, $2, 'cashback', 50, 'test')", [customerId, open.id]);
  await assert.rejects(deleteJobCard(db, open.id), (error: unknown) => error instanceof DeleteRefused && /wallet money/.test((error as Error).message));
  assert.equal(await count("SELECT count(*) AS n FROM job_cards WHERE id = $1", [open.id]), 1, "kept");
  await db.query("DELETE FROM wallet_transactions WHERE job_card_id = $1", [open.id]);
  await assert.rejects(deleteJobCard(db, "00000000-0000-4000-8000-000000000000"), DeleteRefused);
});

test("the root word's script: list, show with its key, delete only that one", async () => {
  let r = await script("9100000099");
  assert.equal(r.code, 3, r.out);
  assert.match(r.out, /\*{6}0099 has no booking/);
  r = await script(PHONE);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, / 1\. App booking BS-\S+ for .+ · Bajaj Pulsar 150 KA01DE0071 · Booked/);
  assert.ok(!r.out.includes(PHONE), "the mobile number is masked");
  r = await script(PHONE, "show", "1");
  assert.equal(r.code, 0, r.out);
  const key = /KEY=([0-9a-f]{8})/.exec(r.out)?.[1];
  assert.ok(key, r.out);
  r = await script(PHONE, "delete", "1", "00000000");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Nothing deleted/);
  r = await script(PHONE, "delete", "1", key!);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /OK {6}BS-\S+ is deleted from the app/);
  r = await script(PHONE);
  assert.equal(r.code, 3, r.out);
});
