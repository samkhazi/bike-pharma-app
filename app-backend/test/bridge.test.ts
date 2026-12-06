/**
 * The workshop bridge against a real MySQL with the old billing database's exact table layout
 * (test/fixtures/old-billing-schema.sql, from its dump) and made-up rows, plus a stand-in Inventory server.
 *
 * Needs MySQL and the mysql command line program:
 *   OLD_DB_TEST=1 OLD_DB_HOST=127.0.0.1 OLD_DB_PORT=3307 OLD_DB_USER=root OLD_DB_PASS=root npm test
 * Skipped when OLD_DB_TEST is not set.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";
import { createOldDb, istTime } from "../src/bridge/old-db.js";
import { pruneDeleted } from "../src/bridge/prune.js";
import { pickupEventOf, runBridgeOnce, serviceCompleteOf, shopLinkOf, type BridgeDeps } from "../src/bridge/sync.js";
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db.js";
import { BACKEND_ROOT, migrate, seed } from "../src/migrations.js";
import { createProviders, type Providers } from "../src/providers.js";
import { deliverBookingSms, deliverBookingWhatsapp } from "../src/worker.js";

const enabled = Boolean(process.env.OLD_DB_TEST);
const SCHEMA = "bs_bridge_test";
const OLD_DB = "bs_old_test";
const API_KEY = "bridge-test-integration-key-0123456789";
const PHONE = "9811100001";

type Json = Record<string, any>;

const mysqlArgs = (database?: string) => [
  "-h", process.env.OLD_DB_HOST ?? "127.0.0.1", "-P", process.env.OLD_DB_PORT ?? "3306", "-u", process.env.OLD_DB_USER ?? "root",
  "--get-server-public-key", "--default-character-set=utf8mb4", ...(database ? [database] : []),
];

function mysql(sql: string, database?: string) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(process.env.MYSQL_BIN ?? "mysql", mysqlArgs(database), { env: { ...process.env, MYSQL_PWD: process.env.OLD_DB_PASS ?? "" } });
    let err = "";
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error(err))));
    child.stdin.end(sql);
  });
}

// One local server plays the bay camera and the Inventory.
const sales: Json[] = [];
const inventoryParts = [
  { id: 11, pno: "06455-KWP-901", name: "Brake shoe set", brand: "Honda", model: "", hsn: "8714", gst: 28, mrp: 500, dUser: 10, stock: 7, rack: "A1", active: true, upd: 1000 },
  { id: 12, pno: "EO-1L-20W40", name: "Engine oil 1 L", brand: "Castrol", model: "", hsn: "2710", gst: 18, mrp: 420, dUser: 0, stock: 40, rack: "B2", active: true, upd: 1001 },
];
const upstream: Server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  if (url.pathname.startsWith("/cam/")) return void res.writeHead(200, { "content-type": "application/vnd.apple.mpegurl" }).end("#EXTM3U\nseg1.ts\n");
  if (req.headers["x-feed-key"] !== "inv-key") return void res.writeHead(401).end();
  if (url.pathname === "/api/feed/parts") {
    const since = Number(url.searchParams.get("since"));
    const parts = inventoryParts.filter((p) => p.upd > since);
    return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ parts, next: Math.max(since, ...parts.map((p) => p.upd)), more: false }));
  }
  if (url.pathname === "/api/import/sales" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      sales.push({ portal: req.headers["x-portal"], ...JSON.parse(body) });
      res.writeHead(200, { "content-type": "application/json" }).end('{"ok":true}');
    });
    return;
  }
  res.writeHead(404).end();
});
const base = await new Promise<string>((resolve) => upstream.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(upstream.address() as AddressInfo).port}`)));

const config = loadConfig({
  ...process.env,
  NODE_ENV: "test",
  BIKE_PHOTOS: "off",
  DB_SCHEMA: SCHEMA,
  JWT_SECRET: "bridge-secret-bridge-secret-bridge-1234",
  OTP_PROVIDER: "console",
  OTP_DEV_CODE: "4719",
  INTEGRATION_API_KEYS: API_KEY,
  PUBLIC_BASE_URL: "http://api.test",
  PUSH_PROVIDER: "none",
  WEBHOOK_URL: "",
  BRIDGE: "on",
  OLD_DB_USER: process.env.OLD_DB_USER ?? "root",
  OLD_DB_BS: OLD_DB,
  OLD_DB_WRITE: "on",
  INVENTORY_URL: base,
  INVENTORY_FEED_KEY: "inv-key",
});
const db = createPool(config);
const app = createApp({ db, config, providers: createProviders(config) });
const deps: BridgeDeps = {
  db,
  config,
  old: createOldDb({
    host: config.OLD_DB_HOST, port: config.OLD_DB_PORT, user: config.OLD_DB_USER!, password: config.OLD_DB_PASS ?? "", database: OLD_DB,
    publicKey: true, bin: config.MYSQL_BIN,
  }),
  inventory: { url: base, feedKey: "inv-key", store: "BS", portal: "desk" },
};

async function call(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (path.startsWith("/integration")) headers["x-api-key"] = API_KEY;
  const response = await app.request(path, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  const text = await response.text();
  return { status: response.status, data: (text ? JSON.parse(text) : {}) as Json };
}

async function run() {
  const summary = await runBridgeOnce(deps);
  assert.deepEqual(summary.errors, [], JSON.stringify(summary.errors));
  return summary;
}

const state: Json = {};
const camUrl = (n: number) => `${base}/cam/bay${n}/index.m3u8`;

before(async () => {
  if (!enabled) return;
  await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await migrate(db, SCHEMA, () => {});
  await seed(db, SCHEMA, ["reference"], () => {});
  await mysql(`DROP DATABASE IF EXISTS ${OLD_DB}; CREATE DATABASE ${OLD_DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
  await mysql(readFileSync(join(BACKEND_ROOT, "test", "fixtures", "old-billing-schema.sql"), "utf8"), OLD_DB);
  // Made-up rows in the shapes the old site really writes: mixed date formats, stray spaces and line ends, prices as text.
  await mysql(`
    INSERT INTO bay (id, name, url, status) VALUES (1, 'BAY 1', '${camUrl(1)}', 'free'), (2, 'BAY 2', '${camUrl(2)}', 'free');
    INSERT INTO mechanic (id, name, address, phone, pic, status, wallet, auth) VALUES (3, 'irfan test', '', '9811100090', '', 'ACTIVE', '0', 'x');
    INSERT INTO service_adviser (id, name, email, phone, status, role, auth) VALUES (1, 'sharath test', 's@test', '9811100091', 'ACTIVE', 'manager', 'x');
    INSERT INTO user (id, userphone, username, wallet) VALUES (501, '${PHONE}', 'ravi kumar', '120'), (502, '9811100002', 'Someone Else', '0');
    INSERT INTO a_bikes (id, user_id, type, make, model, km, reg_no) VALUES
      (701, '501', 'bike', 'Honda', 'Honda sp125', '27800', 'KA17HR3447'), (702, '501', 'scooty', 'Suzuki ', 'Access 125', '-', 'ka-16 ey 5595');
    INSERT INTO cms_products (id, name, serial_no, hsn, gst_included) VALUES (9972, 'Chain sprocket kit', 'CSK-125', '8714', 'yes'), (15491, 'Air filter', 'AF-SP125', '8421', 'yes');
    INSERT INTO job_card (id, user_id, phone, name, vehicle_number, make, model, last_service_date, service_type, service_package, estimated_cost, odo_reading,
        fuel_level, image1, image2, identifier, approval, created_at, slot_start, slot_end, delivery_time, status, stream_status, dd, mm, yy, mechanic_id, bay_id, completed_at)
      VALUES
      (3001, '501', '${PHONE}', 'Ravi', 'KA17HR3447', 'Honda', 'Honda sp125', '', 'GENERAL SERVICING', '125cc', '350', '27800', '20', '', '', '', 'APPROVED',
        '2026-10-20 10:05:00', '10:00:00', '11:00:00', '2026-10-20T17:00', 'COMPLETED\\r\\n', 'STOPPED', '20', '10', '2026', '3', '2', '2026-10-20 16:40:00'),
      (3002, '501', '+91 ${PHONE}', 'Ravi', 'KA16EY5595', 'Suzuki ', 'Access 125', '', 'GENERAL SERVICING', '125cc', '330', '18045', '20', '', '', '', 'APPROVED',
        '28-10-2026 06:42:26 pm', '17:00:00', '18:00:00', '2026-10-28T19:30', 'ONGOING', 'ACTIVE', '28', '10', '2026', '3', '1', NULL),
      (3003, '502', '9811100002', 'Someone Else', 'KA17AB1111', 'TVS', 'Jupiter', '', 'GENERAL SERVICING', '110cc', '330', '1000', '20', '', '', '', 'APPROVED',
        '2026-10-28 11:00:00', '11:00:00', '12:00:00', '', 'ONGOING', 'ACTIVE', '28', '10', '2026', '3', '2', NULL);
    INSERT INTO job_labour_items (job_card_id, labour_name, labour_price, cc_type, is_custom) VALUES
      (3001, 'GENERAL SERVICING', 330, '125cc', 0), (3001, 'Additional Labour – chain set', 150, '125cc', 1), (3002, 'GENERAL SERVICING', 330, '125cc', 0);
    INSERT INTO invoice (id, invoice_no, customer_name, customer_phone, type, total_amount, discount, amount_before_discount, total_tax, payment_status, created_by_email,
        created_by_name, job_card_id, date, time, dd, mm, yy, wallet_used, payment_method, paid_date, split_cash, split_upi, net_payable, round_off, collected_at)
      VALUES (9001, 'BS2627/9001', 'Ravi', '${PHONE}', 'U', '1804', '0', '1529', '275', 'PAID', 'x@test', 'Saniya', 3001, '20-10-2026', '04:30:00pm',
        '20', '10', '2026', '0', 'split', '20-10-2026', 1000.00, 1284.00, 2284.00, 0, '2026-10-20 16:45:00');
    INSERT INTO invoice_items (product_id, name, goods_price, qty, profit, discount, discount_percent, item_price, cgst, sgst, selling_price, invoice_id, dd, mm, yy)
      VALUES (9972, NULL, '1709', '1', '0', '0', '0', '1448.31', '130.35', '130.34', '1709', '9001', '20', '10', '2026'),
             (15491, NULL, '95', '1', '0', '0', '0', '80.51', '7.25', '7.24', '95', '9001', '20', '10', '2026');
    INSERT INTO service_invoice (invoice_id, job_card_id, date) VALUES ('9001', '3001', '20-10-2026');
  `, OLD_DB);
});

after(async () => {
  if (enabled) await mysql(`DROP DATABASE IF EXISTS ${OLD_DB}`).catch(() => {});
  await db.end();
  upstream.close();
});

// an app booking's slot: one hour on the hour (India time), tomorrow (the app takes only these, 10 AM to 7 PM)
const appSlot = (hour: number) => {
  const d = new Date(Date.now() + 24 * 3600_000);
  d.setUTCHours(hour - 6, 30, 0, 0);
  return [d.toISOString(), new Date(d.getTime() + 3600_000).toISOString()];
};

test("old site dates are read as India time", { skip: !enabled }, () => {
  assert.equal(istTime("2026-10-28 16:50:19"), "2026-10-28T11:20:19.000Z");
  assert.equal(istTime("28-10-2026 06:42:26 pm"), "2026-10-28T13:12:26.000Z");
  assert.equal(istTime("2026-10-28T18:55"), "2026-10-28T13:25:00.000Z");
  assert.equal(istTime(""), null);
});

test("first run: bays with cameras, staff and Inventory parts", { skip: !enabled }, async () => {
  const summary = await run();
  assert.equal(summary.bays, 2);
  assert.equal(summary.staff, 2);
  assert.equal(summary.parts, 2);
  const bay = (await db.query(`SELECT name, camera_stream_url FROM ${SCHEMA}.bays WHERE code = 'BAY-1'`)).rows[0];
  assert.deepEqual(bay, { name: "Bay 1", camera_stream_url: camUrl(1) });
  // nobody has logged in yet, so no customer data was copied
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM ${SCHEMA}.job_cards`)).rows[0].n, 0);
});

test("first login copies the customer's old bikes, job cards, bill and wallet once", { skip: !enabled }, async () => {
  assert.equal((await call("POST", "/v1/auth/otp/request", { body: { phone: PHONE } })).status, 200);
  const login = await call("POST", "/v1/auth/otp/verify", { body: { phone: PHONE, code: "4719" } });
  assert.equal(login.status, 200);
  state.token = login.data.accessToken;
  const summary = await run();
  assert.equal(summary.customersImported, 1);
  await run(); // a second run copies nothing again

  const me = await call("GET", "/v1/me", { token: state.token });
  assert.equal(me.data.name, "Ravi Kumar");
  const vehicles = (await call("GET", "/v1/vehicles", { token: state.token })).data;
  const list: Json[] = vehicles.vehicles ?? vehicles.items ?? vehicles;
  assert.deepEqual(list.map((v) => v.registrationNumber).sort(), ["KA16EY5595", "KA17HR3447"]);
  assert.equal(list.find((v) => v.registrationNumber === "KA16EY5595")!.bodyType, "scooter");

  const bookings = (await call("GET", "/v1/bookings", { token: state.token })).data;
  const all: Json[] = bookings.bookings ?? bookings.items ?? bookings;
  assert.equal(all.length, 2, "the other customer's card stays out");
  const done = all.find((b) => b.vehicle.registrationNumber === "KA17HR3447")!;
  const live = all.find((b) => b.vehicle.registrationNumber === "KA16EY5595")!;
  assert.equal(done.status, "delivered");
  assert.equal(done.paid, true);
  assert.deepEqual(done.services.map((s: Json) => s.price).sort(), [150, 330]);
  assert.equal(live.status, "in_service");
  assert.equal(live.bay.name, "Bay 1");
  assert.equal(live.mechanic.name, "Irfan Test");
  assert.equal(live.cameraAvailable, true);
  state.live = live;

  const invoices = (await call("GET", "/v1/invoices", { token: state.token })).data;
  const bills: Json[] = invoices.invoices ?? invoices.items ?? invoices;
  assert.equal(bills.length, 1);
  assert.equal(bills[0].number, "BS2627/9001");
  assert.equal(bills[0].total, 2284);
  assert.equal(bills[0].balanceDue, 0);
  assert.deepEqual(bills[0].payments.map((p: Json) => [p.method, p.amount]).sort(), [["cash", 1000], ["upi", 1284]]);
  assert.ok(bills[0].lines.some((l: Json) => l.label === "Chain sprocket kit" && l.amount === 1709));

  const wallet = (await call("GET", "/v1/wallet", { token: state.token })).data;
  assert.equal(wallet.balance, 120);
  // history is copied quietly: no notification storm on first login
  const notes = (await call("GET", "/v1/notifications", { token: state.token })).data;
  const items: Json[] = notes.notifications ?? notes.items ?? notes;
  assert.ok(!items.some((n) => n.title === "Delivered"));

  const camera = await call("GET", `/v1/bookings/${live.id}/camera`, { token: state.token });
  assert.equal(camera.status, 200);
});

test("live: camera off, labour change, completion with an unpaid bill, then payment", { skip: !enabled }, async () => {
  await mysql("UPDATE job_card SET stream_status = 'STOPPED' WHERE id = 3002; INSERT INTO job_labour_items (job_card_id, labour_name, labour_price) VALUES (3002, 'Brake adjust', 80);", OLD_DB);
  await run();
  let live = (await call("GET", `/v1/bookings/${state.live.id}`, { token: state.token })).data;
  assert.equal(live.cameraAvailable, false);
  assert.equal(live.estimateAmount, 410);
  assert.equal((await call("GET", `/v1/bookings/${state.live.id}/camera`, { token: state.token })).status, 409);

  await mysql(`
    UPDATE job_card SET status = 'COMPLETED', completed_at = '2026-10-28 19:20:00' WHERE id = 3002;
    INSERT INTO invoice (id, invoice_no, customer_name, customer_phone, type, total_amount, discount, amount_before_discount, total_tax, payment_status, created_by_email,
      created_by_name, job_card_id, date, time, dd, mm, yy, wallet_used, payment_method, paid_date, net_payable, round_off)
      VALUES (9002, 'BS2627/9002', 'Ravi', '${PHONE}', 'U', '420', '0', '356', '64', 'PENDING', 'x@test', 'Saniya', 3002, '28-10-2026', '07:10:00pm', '28', '10', '2026', '0', NULL, '', 830, 0);
    INSERT INTO invoice_items (product_id, name, goods_price, qty, profit, discount, discount_percent, item_price, cgst, sgst, selling_price, invoice_id, dd, mm, yy)
      VALUES (15491, 'Engine oil', '420', '1', '0', '0', '0', '355.93', '32.04', '32.03', '420', '9002', '28', '10', '2026');
    INSERT INTO service_invoice (invoice_id, job_card_id, date) VALUES ('9002', '3002', '28-10-2026');`, OLD_DB);
  await run();
  live = (await call("GET", `/v1/bookings/${state.live.id}`, { token: state.token })).data;
  assert.equal(live.status, "delivered");
  assert.equal(live.paid, false);
  const bill = (await call("GET", `/v1/bookings/${state.live.id}/bill`, { token: state.token })).data;
  assert.equal(bill.kind, "due");
  assert.equal(bill.total, 830);
  const invoices = (await call("GET", "/v1/invoices", { token: state.token })).data as Json[];
  assert.equal(invoices.find((i) => i.number === "BS2627/9002")?.source, "workshop");
  const tried = await call("POST", `/v1/bookings/${state.live.id}/pay`, { token: state.token, body: { walletAmount: 0, method: "upi" } });
  assert.equal(tried.status, 409);
  assert.equal(tried.data.error.code, "pay_at_workshop");

  await mysql("UPDATE invoice SET payment_status = 'PAID', payment_method = 'upi', collected_at = '2026-10-28 19:30:00' WHERE id = 9002;", OLD_DB);
  await run();
  live = (await call("GET", `/v1/bookings/${state.live.id}`, { token: state.token })).data;
  assert.equal(live.paid, true);
  const items: Json[] = ((d) => d.notifications ?? d.items ?? d)((await call("GET", "/v1/notifications", { token: state.token })).data);
  assert.ok(items.some((n) => n.title === "Delivered"));
  assert.ok(items.some((n) => n.title === "Paid in full"));
});

test("app booking goes to the old booking list, and reception's job card links back to it", { skip: !enabled }, async () => {
  const added = await call("POST", "/v1/vehicles", { token: state.token, body: { registrationNumber: "KA17EX2231", make: "Bajaj", model: "Pulsar 150", bodyType: "naked" } });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  const services = (await call("GET", "/v1/services")).data;
  const first = (services.services ?? services.items ?? services)[0];
  const [start, end] = appSlot(11);
  const booked = await call("POST", "/v1/bookings", { token: state.token, body: { vehicleId: added.data.id, serviceIds: [first.id], mode: "visit", slotStart: start, slotEnd: end } });
  assert.equal(booked.status, 201, JSON.stringify(booked.data));
  const summary = await run();
  assert.equal(summary.bookingsSent, 1);
  const rows = await deps.old!.select("a_service_bookings", { id: "id", phone: "phone", status: "status", bike: "bike_details", pickup: "pickupType" });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].phone, rows[0].status, rows[0].pickup], [PHONE, "pending", "service_center"]);
  assert.match(String(rows[0].bike), /KA17EX2231/);

  await mysql(`
    INSERT INTO job_card (id, user_id, phone, name, vehicle_number, make, model, last_service_date, service_type, service_package, estimated_cost, odo_reading,
      fuel_level, image1, image2, identifier, approval, created_at, slot_start, slot_end, delivery_time, status, stream_status, dd, mm, yy, mechanic_id, bay_id)
      VALUES (3004, '501', '${PHONE}', 'Ravi', 'KA 17 EX 2231', 'Bajaj', 'Pulsar 150', '', 'GENERAL SERVICING', '150cc', '330', '5000', '20', '', '', '', 'PENDING',
      '2026-11-23 10:00:00', '10:00:00', '11:00:00', '', 'PENDING', 'ACTIVE', '23', '11', '2026', NULL, '2');
    UPDATE a_service_bookings SET status = 'converted';`, OLD_DB);
  await run();
  const same = (await call("GET", `/v1/bookings/${booked.data.id}`, { token: state.token })).data;
  assert.equal(same.status, "at_workshop", "the app booking itself moved; no second job card");
  assert.equal(same.bay.name, "Bay 2");
  assert.equal(same.cameraAvailable, false, "checked in: no live camera");

  // Sam, 1 Dec: an ongoing job card without a mechanic is still only checked in (not Being serviced, no camera);
  // the mechanic manager's Assign (mechanic + bay + ONGOING) starts the service and the camera
  await mysql("UPDATE job_card SET approval = 'APPROVED', status = 'ONGOING' WHERE id = 3004;", OLD_DB);
  await run();
  const waiting = (await call("GET", `/v1/bookings/${booked.data.id}`, { token: state.token })).data;
  assert.equal(waiting.status, "at_workshop", "ongoing without a mechanic: still checked in");
  assert.equal(waiting.cameraAvailable, false);
  await mysql("UPDATE job_card SET mechanic_id = 3 WHERE id = 3004;", OLD_DB);
  await run();
  const started = (await call("GET", `/v1/bookings/${booked.data.id}`, { token: state.token })).data;
  assert.equal(started.status, "in_service");
  assert.equal(started.mechanic.name, "Irfan Test");
  assert.equal(started.cameraAvailable, true);
  const told: Json[] = ((d) => d.notifications ?? d.items ?? d)((await call("GET", "/v1/notifications", { token: state.token })).data);
  assert.ok(told.some((n) => n.title === "Job card created"), "checked in message at the job card");
  assert.ok(told.some((n) => /Irfan Test is working on your Pulsar 150 in Bay 2/.test(n.body)), "service started message with the mechanic");
  state.pulsar = same;
});

test("the Service floor's pickup messages are read", () => {
  const confirmed = pickupEventOf("🛵 Pickup Confirmed — Booking #12",
    "Your home pickup is confirmed! Rihan from Bike Surgeon will come to pick up your bike. Your pickup code is 0482. Tell this code to Rihan only when you hand over your bike.");
  assert.deepEqual(confirmed, { id: 12, kind: "confirmed", code: "0482", person: "Rihan" });
  const nobody = pickupEventOf("🛵 Pickup Confirmed — Booking #7",
    "Your home pickup is confirmed! Our pickup person from Bike Surgeon will come to pick up your bike. Your pickup code is 5531. Tell this code to Our pickup person only when you hand over your bike.");
  assert.deepEqual(nobody, { id: 7, kind: "confirmed", code: "5531", person: null });
  assert.equal(pickupEventOf("✅ Bike Picked Up — Booking #12", "Your bike is picked up.")?.kind, "picked");
  assert.equal(pickupEventOf("🔧 Service Started — KA17EX2231", "Your bike service has started"), null);
});

test("the Service floor's Service complete messages are read", () => {
  assert.equal(serviceCompleteOf("✅ Service Complete — KA 17 HQ 9799",
    "Your bike KA 17 HQ 9799 service is complete at Bike Surgeon (job card #4567). Our advisor does the final check, then the bill comes."), 4567);
  assert.equal(serviceCompleteOf("✅ Service Complete — KA17HQ9799", "Your bike is ready."), null, "no job card number: not ours");
  assert.equal(serviceCompleteOf("🔧 Service Started — KA17EX2231", "Your bike service has started (job card #12)"), null);
  assert.equal(serviceCompleteOf("✅ Bike Picked Up — Booking #12", "Your bike is picked up."), null);
});

test("a home pickup: the pickup person's code, the pick up and the job card reach the app", { skip: !enabled }, async () => {
  const added = await call("POST", "/v1/vehicles", { token: state.token, body: { registrationNumber: "KA17EZ5150", make: "Honda", model: "Activa 6G", bodyType: "scooter" } });
  assert.equal(added.status, 201, JSON.stringify(added.data));
  const address = await call("POST", "/v1/me/addresses", {
    token: state.token,
    body: { label: "Home", area: "Vidyanagar", line: "12, 2nd Main, near Bapuji School, Vidyanagar, Davangere", latitude: 14.4651, longitude: 75.9213 },
  });
  assert.equal(address.status, 201, JSON.stringify(address.data));
  const services = (await call("GET", "/v1/services")).data;
  const first = (services.services ?? services.items ?? services)[0];
  const [start, end] = appSlot(15);
  const booked = await call("POST", "/v1/bookings", {
    token: state.token,
    body: { vehicleId: added.data.id, serviceIds: [first.id], mode: "pickup", pickupAddressId: address.data.id, slotStart: start, slotEnd: end },
  });
  assert.equal(booked.status, 201, JSON.stringify(booked.data));
  assert.equal((await run()).bookingsSent, 1);
  const [row] = await deps.old!.select("a_service_bookings", { id: "id", address: "address", lat: "latitude", lng: "longitude", status: "status" }, "pickupType = 'home'");
  assert.ok(row, "a home pickup in the old booking list");
  assert.match(String(row.address), /Vidyanagar/);
  assert.ok(Math.abs(Number(row.lat) - 14.4651) < 1e-6 && Math.abs(Number(row.lng) - 75.9213) < 1e-6, `${row.lat}, ${row.lng}`);
  const oldId = Number(row.id);

  // the pickup person accepts on the Service floor (pickup.js accept)
  await mysql(`UPDATE a_service_bookings SET status = 'confirmed' WHERE id = ${oldId};
    INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES ('🛵 Pickup Confirmed — Booking #${oldId}',
      'Your home pickup is confirmed! Rihan from Bike Surgeon will come to pick up your bike. Your pickup code is 4821. Tell this code to Rihan only when you hand over your bike.',
      'new', '2026-11-30 19:00:00', '0', '${PHONE}');`, OLD_DB);
  assert.equal((await run()).bookingsFollowed, 1);
  let job = (await call("GET", `/v1/bookings/${booked.data.id}`, { token: state.token })).data;
  assert.equal(job.status, "rider_assigned");
  assert.equal(job.pickupCode, "4821");
  assert.equal(job.rider?.name, "Rihan");
  const inbox: Json[] = ((d) => d.notifications ?? d.items ?? d)((await call("GET", "/v1/notifications", { token: state.token })).data);
  assert.ok(inbox.some((n) => /pickup code is 4821/.test(n.body)), "the customer is told the code");

  // a second run changes nothing
  assert.equal((await run()).bookingsFollowed, 0);

  // picked up with the code (pickup.js picked)
  await mysql(`INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES ('✅ Bike Picked Up — Booking #${oldId}',
      'Your bike is picked up by Rihan. It is on the way to Bike Surgeon.', 'new', '2026-11-30 19:20:00', '0', '${PHONE}');`, OLD_DB);
  await run();
  job = (await call("GET", `/v1/bookings/${booked.data.id}`, { token: state.token })).data;
  assert.equal(job.status, "picked_up");
  assert.equal(job.pickupCode, null, "the code is not needed any more");

  // the advisor makes the job card with another number plate typed: it still lands on this booking
  await mysql(`
    INSERT INTO job_card (id, user_id, phone, name, vehicle_number, make, model, last_service_date, service_type, service_package, estimated_cost, odo_reading,
      fuel_level, image1, image2, identifier, approval, created_at, slot_start, slot_end, delivery_time, status, stream_status, dd, mm, yy, mechanic_id, bay_id)
      VALUES (3005, '501', '${PHONE}', 'Ravi', 'KA 17 EZ 5105', 'Honda', 'Activa', '', 'GENERAL SERVICING', '110cc', '450', '12000', '30', '', '', '', 'PENDING',
      '2026-11-30 19:40:00', '19:40:00', '20:40:00', '', 'PENDING', 'ACTIVE', '30', '11', '2026', NULL, '2');
    UPDATE a_service_bookings SET status = 'converted' WHERE id = ${oldId};`, OLD_DB);
  await run();
  job = (await call("GET", `/v1/bookings/${booked.data.id}`, { token: state.token })).data;
  assert.equal(job.status, "at_workshop", "the booking moved on; no second job card");
});

// after the home pickup test: the bridge reads new job cards by id, so job card 3008 comes after its 3005
test("Service complete on the Service floor: the app shows Service complete before the bill, then Delivered with it", { skip: !enabled }, async () => {
  await mysql(`
    INSERT INTO job_card (id, user_id, phone, name, vehicle_number, make, model, last_service_date, service_type, service_package, estimated_cost, odo_reading,
      fuel_level, image1, image2, identifier, approval, created_at, slot_start, slot_end, delivery_time, status, stream_status, dd, mm, yy, mechanic_id, bay_id)
      VALUES (3008, '501', '${PHONE}', 'Ravi', 'KA17SC0008', 'Bajaj', 'Pulsar 150', '', 'GENERAL SERVICING', '150cc', '500', '30100', '30', '', '', '', 'APPROVED',
      '2026-12-01 10:00:00', '10:00:00', '11:00:00', '2026-12-01T17:00', 'ONGOING', 'ACTIVE', '01', '12', '2026', '3', '1');`, OLD_DB);
  await run();
  const mine = ((d) => d.bookings ?? d.items ?? d)((await call("GET", "/v1/bookings", { token: state.token })).data) as Json[];
  const jc = mine.find((b) => b.vehicle?.registrationNumber === "KA17SC0008");
  assert.ok(jc, "the job card reached the app");
  assert.equal(jc.status, "in_service");

  // Work done (like Pause in the billing database), then Service complete: its message with the job card number
  await mysql(`UPDATE job_card SET status = 'STREAM_STOPPED', stream_status = 'STOPPED', completed_at = '2026-12-01 16:10:00' WHERE id = 3008;
    INSERT INTO a_notification (title, description, status, datetime, user_id, user_phone) VALUES ('✅ Service Complete — KA17SC0008',
      'Your bike KA17SC0008 service is complete at Bike Surgeon (job card #3008). Our advisor does the final check, then the bill comes.', 'new', '2026-12-01 16:30:00', '501', '${PHONE}');`, OLD_DB);
  assert.equal((await run()).serviceComplete, 1);
  let job = (await call("GET", `/v1/bookings/${jc.id}`, { token: state.token })).data;
  assert.equal(job.status, "job_closed");
  assert.equal(job.invoiceId ?? null, null, "no invoice is made by Service complete");
  const inbox: Json[] = ((d) => d.notifications ?? d.items ?? d)((await call("GET", "/v1/notifications", { token: state.token })).data);
  const told = inbox.find((n) => n.title === "Service complete" && /final check and the bill come next/.test(n.body));
  assert.ok(told, "the customer is told: Service complete, the bill comes next");
  assert.notEqual(told.kind, "payment");
  assert.equal((await call("GET", `/v1/bookings/${jc.id}/bill`, { token: state.token })).data.kind, "estimate");

  // the same message again, or a later run: nothing changes; the floor's STREAM_STOPPED never moves the app back
  assert.equal((await run()).serviceComplete, 0);
  job = (await call("GET", `/v1/bookings/${jc.id}`, { token: state.token })).data;
  assert.equal(job.status, "job_closed");

  // the bill from the counter: Delivered
  await mysql(`UPDATE job_card SET status = 'COMPLETED' WHERE id = 3008;
    INSERT INTO invoice (id, invoice_no, customer_name, customer_phone, type, total_amount, discount, amount_before_discount, total_tax, payment_status, created_by_email,
      created_by_name, job_card_id, date, time, dd, mm, yy, wallet_used, payment_method, paid_date, net_payable, round_off)
      VALUES (9008, 'BS2627/9008', 'Ravi', '${PHONE}', 'U', '590', '0', '500', '90', 'PENDING', 'x@test', 'Saniya', 3008, '01-12-2026', '05:10:00pm', '01', '12', '2026', '0', NULL, '', 590, 0);
    INSERT INTO service_invoice (invoice_id, job_card_id, date) VALUES ('9008', '3008', '01-12-2026');`, OLD_DB);
  await run();
  job = (await call("GET", `/v1/bookings/${jc.id}`, { token: state.token })).data;
  assert.equal(job.status, "delivered");
  assert.equal((await call("GET", `/v1/bookings/${jc.id}/bill`, { token: state.token })).data.kind, "due");
});

test("an extra part by Inventory part number, approved, closed in the app: stock leaves the Inventory once", { skip: !enabled }, async () => {
  const raised = await call("POST", `/integration/v1/job-cards/${state.pulsar.number}/extras`, { body: { partNo: "06455 kwp 901", note: "Worn out", raisedByLabel: "Irfan, Bay 2" } });
  assert.equal(raised.status, 201, JSON.stringify(raised.data));
  const extra = raised.data.extras.find((e: Json) => e.partName === "Brake shoe set");
  assert.equal(extra.amount, 450, "MRP 500 less the 10% customer discount");
  assert.equal((await call("POST", `/v1/bookings/${state.pulsar.id}/extras/${extra.id}/decision`, { token: state.token, body: { approve: true } })).status, 200);
  const closed = await call("POST", `/integration/v1/job-cards/${state.pulsar.number}/close`, { body: {} });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  assert.equal((await call("POST", "/integration/v1/job-cards/BS-0000-000000/extras", { body: { partNo: "NOPE-1" } })).status, 404);

  await run();
  await run();
  assert.equal(sales.length, 1, "sent once");
  assert.equal(sales[0].portal, "desk");
  assert.deepEqual(sales[0].bills[0].lines.map((l: Json) => [l.pno, l.qty]), [["06455-KWP-901", 1]]);
});

test("unknown part numbers are refused", { skip: !enabled }, async () => {
  const res = await call("POST", `/integration/v1/job-cards/${state.pulsar.number}/extras`, { body: { partNo: "NOPE-1" } });
  assert.ok(res.status === 400 || res.status === 409, JSON.stringify(res.data));
});

test("counter bills: the shop's parts bills on the customer's number, read live (no job card, finished only)", { skip: !enabled }, async () => {
  await mysql(`
    INSERT INTO invoice (id, invoice_no, customer_name, customer_phone, type, total_amount, discount, amount_before_discount, total_tax, payment_status,
        job_card_id, date, time, dd, mm, yy, wallet_used, special_discount, coupon_code, coupon_discount, payment_method, split_cash, split_upi, net_payable, round_off, collected_at)
      VALUES
      (9101, 'BS2627/9101', 'Ravi', '${PHONE}', 'U', '545', '50', '595', '83', 'PAID', NULL, '05-11-2026', '11:15:00am', '05', '11', '2026', '0', '20', 'DIWALI', 25.00,
        'split', 200.00, 299.00, 499.00, -1, '2026-11-05 11:20:00'),
      (9102, NULL, 'Ravi', '+91 ${PHONE}', 'M', '120', '0', '120', '18', 'CREDIT', 0, '07-11-2026', '05:00:00pm', '07', '11', '2026', '0', NULL, NULL, 0,
        NULL, 0, 0, NULL, NULL, NULL),
      (9103, 'BS2627/9103', 'Ravi', '${PHONE}', 'U', '95', '0', '95', '14', 'PENDING', NULL, '08-11-2026', '10:00:00am', '08', '11', '2026', '0', NULL, NULL, 0,
        NULL, 0, 0, NULL, NULL, NULL),
      (9104, 'BS2627/9104', 'Someone Else', '9811100002', 'U', '95', '0', '95', '14', 'PAID', NULL, '08-11-2026', '10:00:00am', '08', '11', '2026', '0', NULL, NULL, 0,
        'cash', 0, 0, 95, 0, NULL);
    INSERT INTO invoice_items (product_id, name, goods_price, qty, profit, discount, discount_percent, item_price, cgst, sgst, selling_price, invoice_id, dd, mm, yy, serial_no)
      VALUES
      (9972, NULL, '250', '2', '0', '50', '10', '381.36', '34.32', '34.32', '450', '9101', '05', '11', '2026', NULL),
      (15491, 'Air filter SP125', '95', '1', '0', '0', '0', '80.51', '7.25', '7.24', '95', '9101', '05', '11', '2026', 'AF-SP125'),
      (15491, NULL, '120', '1', '0', '0', '0', '101.69', '9.16', '9.15', '120', '9102', '07', '11', '2026', NULL),
      (15491, NULL, '95', '1', '0', '0', '0', '80.51', '7.25', '7.24', '95', '9103', '08', '11', '2026', NULL),
      (15491, NULL, '95', '1', '0', '0', '0', '80.51', '7.25', '7.24', '95', '9104', '08', '11', '2026', NULL);`, OLD_DB);
  const out = await call("GET", "/v1/counter-bills", { token: state.token });
  assert.equal(out.status, 200, JSON.stringify(out.data));
  assert.equal(out.data.available, true);
  // newest first; not the service bills (job cards), not the bill still open at the counter, not another number's bill
  assert.deepEqual(out.data.bills.map((b: Json) => b.number), ["BS2627/9102", "BS2627/9101"]);
  const [credit, paid] = out.data.bills;
  assert.deepEqual([credit.status, credit.total, credit.paidWith], ["credit", 120, [{ method: "credit", amount: 120 }]]);
  assert.equal(credit.items[0].name, "Air filter", "the part's own name when the bill line has none");
  assert.deepEqual(paid.items.map((i: Json) => [i.name, i.partNo, i.quantity, i.mrp, i.discount, i.amount]),
    [["Chain sprocket kit", "CSK-125", 2, 250, 50, 450], ["Air filter SP125", "AF-SP125", 1, 95, 0, 95]]);
  assert.deepEqual(
    [paid.itemsTotal, paid.itemDiscount, paid.specialDiscount, paid.couponDiscount, paid.couponCode, paid.walletUsed, paid.roundOff, paid.total, paid.gstAmount],
    [545, 50, 20, 25, "DIWALI", 0, -1, 499, 83],
  );
  assert.deepEqual(paid.paidWith, [{ method: "cash", amount: 200 }, { method: "upi", amount: 299 }]);
  assert.equal(paid.issuedAt, "2026-11-05T05:50:00.000Z");
});

test("first login of a shop customer: no name question, their bikes and job cards are in before the app opens", { skip: !enabled }, async () => {
  // "Someone Else" (old app user 502, job card 3003) never logged in; the API now reads the shop's records at the login itself
  const woken: string[] = [];
  const shopApp = createApp({ db, config, providers: createProviders(config), shop: shopLinkOf(deps, () => woken.push("wake")) });
  const ask = async (method: string, path: string, body?: unknown, token?: string) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await shopApp.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, data: (await response.json()) as Json };
  };
  assert.equal((await ask("POST", "/v1/auth/otp/request", { phone: "9811100002" })).status, 200);
  const login = await ask("POST", "/v1/auth/otp/verify", { phone: "9811100002", code: "4719" });
  assert.equal(login.status, 200);
  assert.equal(login.data.isNewCustomer, false, "a shop customer is not asked to make an account");
  assert.equal(login.data.shopRecords, "ready");
  assert.equal(login.data.customer.name, "Someone Else");
  const token = login.data.accessToken;
  assert.equal((await ask("GET", "/v1/me", undefined, token)).data.name, "Someone Else");
  const bikes: Json[] = (await ask("GET", "/v1/vehicles", undefined, token)).data as unknown as Json[];
  assert.deepEqual(bikes.map((v) => v.registrationNumber), ["KA17AB1111"]);
  const bookings: Json[] = (await ask("GET", "/v1/bookings", undefined, token)).data as unknown as Json[];
  assert.equal(bookings.length, 1);
  assert.equal(bookings[0].status, "in_service");
  assert.deepEqual(woken, [], "copied at the login, no bridge round needed");
  assert.equal((await run()).customersImported, 0, "a bridge round does not copy them again");
  assert.equal((await ask("GET", "/v1/vehicles", undefined, token)).data.length, 1);

  // a number the shop does not know: a new customer, as before
  assert.equal((await ask("POST", "/v1/auth/otp/request", { phone: "9811100077" })).status, 200);
  const fresh = await ask("POST", "/v1/auth/otp/verify", { phone: "9811100077", code: "4719" });
  assert.equal(fresh.data.isNewCustomer, true);
  assert.equal(fresh.data.shopRecords, "none");
  assert.equal(fresh.data.customer.name, "");
});

/** The root word "resend" runs scripts/booking-messages.ts like this: its printout and exit code. */
function bookingMessages(env: Record<string, string>, ...args: string[]) {
  return new Promise<{ code: number | null; out: string }>((resolve) => {
    const child = spawn(process.execPath, ["--import", "tsx", join(BACKEND_ROOT, "scripts", "booking-messages.ts"), ...args], {
      cwd: BACKEND_ROOT,
      env: { ...process.env, DB_SCHEMA: SCHEMA, OLD_DB_BS: OLD_DB, OTP_PROVIDER: "console", ...env },
    });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("close", (code) => resolve({ code, out }));
  });
}

test("resend: a customer's bookings with their time (app and website), then the booking confirmation again", { skip: !enabled }, async () => {
  // the SMS gateway and the WhatsApp API, played here
  const got: { path: string; query: Record<string, string>; body: Json | null }[] = [];
  const fake = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x");
      got.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), body: body ? JSON.parse(body) : null });
      res.writeHead(200, { "content-type": "application/json" }).end(url.pathname === "/wa" ? '{"success":"true"}' : '{"status":"success","message":"sent"}');
    });
  });
  const fakeBase = await new Promise<string>((resolve) => fake.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(fake.address() as AddressInfo).port}`)));
  const on = {
    SMARTPING_API_KEY: "resend.test-key-0123456789", SMARTPING_API_URL: `${fakeBase}/wa`,
    BOOKING_SMS: "renflair", RENFLAIR_API_KEY: "abc123KEY", RENFLAIR_BOOKING_URL: `${fakeBase}/sms`,
  };
  try {
    // a booking from the website for tomorrow (a day, no hour) and a new app booking of the same customer
    const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + 86_400_000));
    const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${tomorrow}T12:00:00+05:30`));
    await mysql(`INSERT INTO a_service_bookings (user_id, name, phone, type, pickupType, address, latitude, longitude, bike_details, note, date_time, scheduled_for, status)
      VALUES (501, 'Ravi W', '+91 ${PHONE}', 'General Service', 'home', 'Near the bus stand', '', '', 'Honda Shine KA17HR3447', '', '2026-11-30 18:00:00', '${tomorrow}', 'pending');`, OLD_DB);
    const bike = await call("POST", "/v1/vehicles", { token: state.token, body: { registrationNumber: "KA17RS1001", make: "Bajaj", model: "Pulsar 150", bodyType: "naked" } });
    assert.equal(bike.status, 201, JSON.stringify(bike.data));
    const services = (await call("GET", "/v1/services")).data;
    const first = (services.services ?? services.items ?? services)[0];
    const [start, end] = appSlot(17);
    const booked = await call("POST", "/v1/bookings", { token: state.token, body: { vehicleId: bike.data.id, serviceIds: [first.id], mode: "visit", slotStart: start, slotEnd: end } });
    assert.equal(booked.status, 201, JSON.stringify(booked.data));
    await run();   // the bridge puts the app booking in the old list too: it is not listed twice

    const list = await bookingMessages(on, PHONE);
    assert.equal(list.code, 0, list.out);
    assert.match(list.out, new RegExp(`\\[1\\] App booking ${booked.data.number} · booked`), list.out);
    assert.equal(list.out.match(/\(old app or website\)/g)?.length, 1, list.out);
    const web = list.out.match(/\[(\d+)\] Booking #(\d+) \(old app or website\) · pending · Ravi W\n {6}Day: {7}(.+)\n/);
    assert.ok(web, list.out);
    assert.equal(web[3], day);
    assert.match(list.out, /Work: {6}General Service · pickup from home/);
    assert.equal((await bookingMessages(on, "9811199999")).code, 3, "a number without bookings");

    // the website booking: its WhatsApp (the day) and SMS (its booking number) go straight away
    const sent = await bookingMessages(on, PHONE, "send", web[1]);
    assert.equal(sent.code, 0, sent.out);
    assert.match(sent.out, /OK {6}booking SMS sent to \*{6}0001/);
    assert.match(sent.out, /OK {6}booking WhatsApp sent to \*{6}0001/);
    const wa = got.find((g) => g.path === "/wa");
    assert.equal(wa?.body?.destination, `+91${PHONE}`);
    assert.equal(wa?.body?.campaignName, "app_booking_confirmed");
    assert.deepEqual(wa?.body?.templateParams, ["Ravi W", day, "Honda Shine KA17HR3447", "General Service", "We pick up your bike from your address"]);
    const sms = got.find((g) => g.path === "/sms");
    assert.deepEqual([sms?.query.PHONE, sms?.query.OID], [PHONE, web[2]]);
    assert.ok(Number(sms?.query.HOUR) >= 1);

    // the app booking: its first messages as for every new booking, then the same again from the app's queue
    const calls: string[] = [];
    const worker = { ...config, bookingSms: true, bookingWhatsapp: true };
    const fakes: Providers = {
      ...createProviders(config),
      bookingSms: { send: async (phone, number) => void calls.push(`sms ${phone.slice(-4)} ${number}`) },
      whatsapp: { send: async (phone, campaign, _name, params) => void calls.push(`wa ${phone.slice(-4)} ${campaign} ${params[1]}`) },
    };
    const work = async () => { await deliverBookingSms(db, worker, fakes); await deliverBookingWhatsapp(db, worker, fakes); };
    await work();
    const before = calls.length;
    let done = false;
    const child = bookingMessages(on, PHONE, "send", "1").finally(() => (done = true));
    while (!done) {
      await work();
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    const again = await child;
    assert.equal(again.code, 0, again.out);
    assert.match(again.out, new RegExp(`== The booking confirmation of App booking ${booked.data.number}`));
    assert.match(again.out, /OK {6}booking SMS sent/);
    assert.match(again.out, /OK {6}booking WhatsApp sent/);
    assert.deepEqual(calls.slice(before).map((line) => line.split(" ").slice(0, 2).join(" ")).sort(), ["sms 0001", "wa 0001"]);
    assert.ok(calls.slice(before).some((line) => line.startsWith("wa 0001 app_booking_confirmed")));
  } finally {
    fake.close();
  }
});

test("deleted in the shop, gone from the app (BRIDGE_PRUNE): after two checks 5 minutes apart, never one with a bill", { skip: !enabled }, async () => {
  // a new job card in the shop for the app's customer, and a new app booking that goes to the shop's booking list
  await mysql(`
    INSERT INTO job_card (id, user_id, phone, name, vehicle_number, make, model, last_service_date, service_type, service_package, estimated_cost, odo_reading,
      fuel_level, image1, image2, identifier, approval, created_at, slot_start, slot_end, delivery_time, status, stream_status, dd, mm, yy, mechanic_id, bay_id)
      VALUES (3101, '501', '${PHONE}', 'Ravi', 'KA17HR3447', 'Honda', 'Honda sp125', '', 'GENERAL SERVICING', '125cc', '330', '28100', '20', '', '', '', 'PENDING',
      '2026-12-02 10:00:00', '10:00:00', '11:00:00', '', 'PENDING', 'ACTIVE', '2', '12', '2026', NULL, '1');`, OLD_DB);
  const bike = await call("POST", "/v1/vehicles", { token: state.token, body: { registrationNumber: "KA17PR0001", make: "TVS", model: "Apache RTR 160", bodyType: "naked" } });
  assert.equal(bike.status, 201, JSON.stringify(bike.data));
  const services = (await call("GET", "/v1/services")).data;
  const first = (services.services ?? services.items ?? services)[0];
  const [start, end] = appSlot(14);
  const booked = await call("POST", "/v1/bookings", { token: state.token, body: { vehicleId: bike.data.id, serviceIds: [first.id], mode: "visit", slotStart: start, slotEnd: end } });
  assert.equal(booked.status, 201, JSON.stringify(booked.data));
  await run();
  const ref = async (oldId: number) => (await db.query(`SELECT entity_id FROM ${SCHEMA}.external_references
    WHERE entity_type = 'job_card' AND system = 'old_bs' AND external_id = $1`, [String(oldId)])).rows[0]?.entity_id as string | undefined;
  const there = async (id: string) => (await db.query(`SELECT count(*)::int AS n FROM ${SCHEMA}.job_cards WHERE id = $1`, [id])).rows[0].n === 1;
  const jobId = await ref(3101);
  assert.ok(jobId, "the shop's new job card is in the app");
  const oldBooking = Number((await db.query(`SELECT old_booking_id FROM ${SCHEMA}.bridge_booking_requests WHERE job_card_id = $1`, [booked.data.id])).rows[0]?.old_booking_id);
  assert.ok(oldBooking > 0, "the app booking is in the shop's booking list");
  const billed = await ref(3001);
  assert.ok(billed && (await there(billed)));

  // deleted in the shop (with the one that has a bill in the app); switched off, nothing happens
  await mysql(`DELETE FROM job_card WHERE id IN (3101, 3001); DELETE FROM a_service_bookings WHERE id = ${oldBooking};`, OLD_DB);
  assert.equal((await run()).removed, 0);
  assert.ok(await there(jobId));

  const on: BridgeDeps = { ...deps, config: { ...config, BRIDGE_PRUNE: "on" } };
  const t0 = Date.now() + 86_400_000;
  assert.equal(await pruneDeleted(on, t0), 0, "first check: only noted");
  assert.equal(await pruneDeleted(on, t0 + 60_000), 0, "a minute later: not checked again");
  assert.ok(await there(jobId));
  assert.equal(await pruneDeleted(on, t0 + 5 * 60_000), 2, "5 minutes later: both go");
  assert.ok(!(await there(jobId)), "the job card deleted in the shop is gone");
  assert.ok(!(await there(booked.data.id)), "the booking deleted in the shop is gone");
  assert.equal(await ref(3101), undefined, "its link went too, so the bridge never brings it back");
  assert.ok(await there(billed), "the job card with a bill in the app stays");
  assert.equal((await call("GET", `/v1/bookings/${booked.data.id}`, { token: state.token })).status, 404);
  const log = JSON.parse((await db.query(`SELECT value FROM ${SCHEMA}.bridge_state WHERE key = 'prune_log'`)).rows[0].value) as { what: string }[];
  assert.equal(log.length, 2);
  assert.match(log.map((line) => line.what).join(" | "), /job card #3101 deleted in the shop/);
  assert.match(log.map((line) => line.what).join(" | "), new RegExp(`booking #${oldBooking} deleted in the shop`));
  await run();
  assert.equal(await ref(3101), undefined, "not copied again");

  // the shop's table looks emptied or replaced: nothing is taken
  const emptied: BridgeDeps = { ...on, old: { select: async (_table, cols) => (cols.m ? [{ m: 1 }] : []), write: async () => "" } };
  await assert.rejects(pruneDeleted(emptied, t0 + 20 * 60_000), /looks empty or replaced/);
});
