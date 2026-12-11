/**
 * End-to-end test of the customer and integration APIs against a real PostgreSQL database.
 * Uses DATABASE_URL with a throwaway schema (bs_test), so it also exercises the DB_SCHEMA option.
 *
 *   docker compose up -d db && npm test
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db.js";
import { BACKEND_ROOT, migrate, seed } from "../src/migrations.js";
import { AppError } from "../src/errors.js";
import { createProviders, type VehicleLookupResult } from "../src/providers.js";
import { deliverBookingSms, deliverBookingWhatsapp, deliverWebhooks } from "../src/worker.js";

const SCHEMA = "bs_test";
const API_KEY = "test-integration-key-0123456789abcdef";
const WEBHOOK_SECRET = "test-webhook-secret";

const received: { headers: Record<string, string | string[] | undefined>; body: string }[] = [];
let upstream: Server;
let upstreamUrl = "";
let rangeKm = 40; // the km set in the fake ERP (a test changes it)

function listen(server: Server) {
  return new Promise<string>((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
}

// One local server plays both the bay camera and the CRM's webhook receiver.
upstream = createServer((req, res) => {
  if (req.url?.startsWith("/hook")) {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      received.push({ headers: req.headers, body });
      res.writeHead(200).end();
    });
    return;
  }
  // the ERP's admin panel: the online booking range (Sam 4 Dec 2026)
  if (req.url === "/api/pub/range") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ on: true, lat: 14.4734864, lng: 75.8880148, km: rangeKm }));
  if (req.url === "/cam/bay03/index.m3u8") return void res.writeHead(200, { "content-type": "application/vnd.apple.mpegurl" }).end("#EXTM3U\nseg1.ts\n");
  if (req.url === "/cam/bay03/seg1.ts") return void res.writeHead(200, { "content-type": "video/mp2t" }).end("segment");
  res.writeHead(404).end();
});
upstreamUrl = await listen(upstream);

const config = loadConfig({
  ...process.env,
  NODE_ENV: "test",
  BIKE_PHOTOS: "off",
  DB_SCHEMA: SCHEMA,
  JWT_SECRET: "test-secret-test-secret-test-secret-1234",
  OTP_PROVIDER: "console",
  OTP_DEV_CODE: "4719",
  REVIEW_PHONE: "9000000009",
  REVIEW_CODE: "2468",
  INTEGRATION_API_KEYS: API_KEY,
  WEBHOOK_URL: `${upstreamUrl}/hook`,
  WEBHOOK_SECRET,
  PUBLIC_BASE_URL: "http://api.test",
  PUSH_PROVIDER: "none",
  ERP_ADMIN_URL: upstreamUrl,
});
const db = createPool(config);
const app = createApp({ db, config, providers: createProviders(config) });

type Json = Record<string, any>;

async function call(method: string, path: string, options: { token?: string; key?: string | null; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (path.startsWith("/integration") && options.key !== null) headers["x-api-key"] = options.key ?? API_KEY;
  const response = await app.request(path, { method, headers, body: options.body === undefined ? undefined : JSON.stringify(options.body) });
  const text = await response.text();
  let data: Json = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { status: response.status, data };
}

async function signIn(phone: string, referralCode?: string) {
  assert.equal((await call("POST", "/v1/auth/otp/request", { body: { phone } })).status, 200);
  const res = await call("POST", "/v1/auth/otp/verify", { body: { phone, code: "4719", referralCode } });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data;
}

const tomorrow = (hour: number) => {
  const date = new Date(Date.now() + 24 * 3600 * 1000);
  date.setUTCHours(hour - 5, 30, 0, 0);
  return date.toISOString();
};

before(async () => {
  await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await migrate(db, SCHEMA, () => {});
  await seed(db, SCHEMA, ["reference"], () => {});
});

after(async () => {
  await db.end();
  upstream.close();
});

const state: Json = {};

test("health and docs", async () => {
  assert.deepEqual((await call("GET", "/health/ready")).data.status, "ready");
  const spec = await call("GET", "/openapi.json");
  assert.equal(spec.status, 200);
  assert.ok(spec.data.paths["/v1/bookings"] && spec.data.paths["/integration/v1/job-cards/{ref}/status"]);
});

test("OTP login creates accounts and links referrals", async () => {
  const referrer = await signIn("9000000001");
  assert.equal(referrer.isNewCustomer, true);
  state.referrer = referrer;

  await call("POST", "/v1/auth/otp/request", { body: { phone: "+91 90000 00002" } });
  const wrong = await call("POST", "/v1/auth/otp/verify", { body: { phone: "9000000002", code: "0000" } });
  assert.equal(wrong.status, 401);

  const rider = await signIn("9000000002", referrer.customer.referralCode);
  assert.equal(rider.customer.phone, "+919000000002");
  state.token = rider.accessToken;
  state.refresh = rider.refreshToken;

  const again = await signIn("9000000002");
  assert.equal(again.isNewCustomer, false);

  const refreshed = await call("POST", "/v1/auth/refresh", { body: { refreshToken: state.refresh } });
  assert.equal(refreshed.status, 200);
  assert.equal((await call("POST", "/v1/auth/refresh", { body: { refreshToken: state.refresh } })).status, 401, "refresh tokens rotate");

  assert.equal((await call("GET", "/v1/me")).status, 401);
  const me = await call("PATCH", "/v1/me", { token: state.token, body: { name: "Ravi Kumar", language: "Kannada" } });
  assert.equal(me.data.name, "Ravi Kumar");
});

test("garage, address and catalogue", async () => {
  const address = await call("POST", "/v1/me/addresses", {
    token: state.token,
    body: { label: "Home", area: "PJ Extension", line: "12, 4th Main, PJ Extension, Davangere", contactPhone: "9000000002" },
  });
  assert.equal(address.status, 201);
  state.addressId = address.data.id;

  const vehicle = await call("POST", "/v1/vehicles", {
    token: state.token,
    body: { registrationNumber: "ka 17 ab-1234", make: "Bajaj", model: "Pulsar 150", bodyType: "commuter", colourHex: "#1f2023", makeYear: 2021, odometerKm: 18000 },
  });
  assert.equal(vehicle.status, 201, JSON.stringify(vehicle.data));
  assert.equal(vehicle.data.registrationNumber, "KA17AB1234");
  state.vehicleId = vehicle.data.id;

  const duplicate = await call("POST", "/v1/vehicles", { token: state.token, body: { registrationNumber: "KA17AB1234", make: "Bajaj", model: "Pulsar", bodyType: "commuter" } });
  assert.equal(duplicate.status, 409);

  const services = await call("GET", "/v1/services");
  assert.equal(services.data.length, 6);
  const offers = await call("GET", "/v1/offers");
  assert.ok(offers.data.some((offer: Json) => offer.id === "first"));
  const workshop = await call("GET", "/v1/workshop");
  // the workshop's own desk and number, not the first advisor on the list
  assert.deepEqual(workshop.data.advisor, { name: "Advisor desk", phone: workshop.data.phone });

  assert.equal((await call("POST", "/v1/vehicles/lookup", { token: state.token, body: { registrationNumber: "KA17AB1234" } })).status, 501);
});

test("booking with an offer creates a job card", async () => {
  const booking = await call("POST", "/v1/bookings", {
    token: state.token,
    body: { vehicleId: state.vehicleId, serviceIds: ["general"], mode: "pickup", slotStart: tomorrow(14), slotEnd: tomorrow(15), pickupAddressId: state.addressId, offerId: "first" },
  });
  assert.equal(booking.status, 201, JSON.stringify(booking.data));
  assert.match(booking.data.number, /^BS-\d{4}-\d{6}$/);
  assert.equal(booking.data.status, "booked");
  assert.equal(booking.data.estimateAmount, 1349);
  assert.equal(booking.data.advisor, null, "a booking has no advisor until its job card is made at the workshop");
  state.bookingId = booking.data.id;
  state.number = booking.data.number;

  const second = await call("POST", "/v1/bookings", {
    token: state.token,
    body: { vehicleId: state.vehicleId, serviceIds: ["wash"], mode: "visit", slotStart: tomorrow(10), slotEnd: tomorrow(11) },
  });
  assert.equal(second.status, 409);
  assert.equal(second.data.error.code, "vehicle_has_open_booking");

  const bill = await call("GET", `/v1/bookings/${state.bookingId}/bill`, { token: state.token });
  assert.equal(bill.data.kind, "estimate");
  assert.equal(bill.data.tax, 243);
  assert.equal(bill.data.total, 1592);
});

test("online bookings only within the range of the showroom; the Service floor's slots and old bookings (Sam 4 Dec 2026)", async () => {
  const workshop = await call("GET", "/v1/workshop");
  assert.deepEqual(workshop.data.bookingRange, { km: 40, latitude: 14.4734864, longitude: 75.8880148 });
  // Bengaluru is about 250 km away: out of the 40 km range (checked before anything else of the booking)
  const far = await call("POST", "/v1/bookings", {
    token: state.token,
    body: { vehicleId: state.vehicleId, serviceIds: ["wash"], mode: "visit", slotStart: tomorrow(16), slotEnd: tomorrow(17), latitude: 12.9716, longitude: 77.5946 },
  });
  assert.equal(far.status, 422, JSON.stringify(far.data));
  assert.equal(far.data.error.code, "out_of_area");
  assert.equal(far.data.error.message, "Out of service area. Online booking is not available at your location. Please visit or call Bike Surgeon.");
  // a point in Davangere passes the range (this bike already has a booking, so that answers)
  const near = await call("POST", "/v1/bookings", {
    token: state.token,
    body: { vehicleId: state.vehicleId, serviceIds: ["wash"], mode: "visit", slotStart: tomorrow(16), slotEnd: tomorrow(17), latitude: 14.46, longitude: 75.92 },
  });
  assert.equal(near.status, 409, JSON.stringify(near.data));
  assert.equal(near.data.error.code, "vehicle_has_open_booking");
  // Sam 6 Dec: the km changed in the ERP counts for the very next booking (no wait for the minute the app's details keep it).
  // Ranebennur is about 33 km in a straight line: inside 40 km, outside 30 km.
  const ranebennur = { latitude: 14.623, longitude: 75.6216 };
  rangeKm = 30;
  const outside = await call("POST", "/v1/bookings", {
    token: state.token,
    body: { vehicleId: state.vehicleId, serviceIds: ["wash"], mode: "visit", slotStart: tomorrow(16), slotEnd: tomorrow(17), ...ranebennur },
  });
  assert.equal(outside.status, 422, JSON.stringify(outside.data));
  assert.equal(outside.data.error.code, "out_of_area");
  rangeKm = 40;
  const inside = await call("POST", "/v1/bookings", {
    token: state.token,
    body: { vehicleId: state.vehicleId, serviceIds: ["wash"], mode: "visit", slotStart: tomorrow(16), slotEnd: tomorrow(17), ...ranebennur },
  });
  assert.equal(inside.data.error.code, "vehicle_has_open_booking", JSON.stringify(inside.data));

  const slots = await call("GET", "/integration/v1/slots");
  assert.equal(slots.status, 200, JSON.stringify(slots.data));
  assert.ok(Array.isArray(slots.data) && slots.data.length >= 1);
  assert.equal(slots.data[1].slots.length, 9);
  const booked = (slots.data as Json[]).flatMap((d) => d.slots as Json[]).find((x) => Date.parse(x.start) === Date.parse(tomorrow(14)));
  assert.ok(booked, "the slot of the booking above is in the list");
  assert.equal(booked!.label, "3–4 PM");
  assert.equal(booked!.left, 1, "the booking above took one of the 2 places");
  assert.equal((await call("GET", "/integration/v1/old-bookings/987654")).status, 404);
});

test("the booking SMS goes once to the customer's number, with the booking number and the hours until its time", async () => {
  const texts: { phone: string; number: string; hours: number }[] = [];
  let refuse = true;
  const providers = {
    ...createProviders(config),
    bookingSms: {
      send: async (phone: string, number: string, hours: number) => {
        if (refuse) throw new Error("the SMS gateway did not send it (HTTP 200): FAILED");
        texts.push({ phone, number, hours });
      },
    },
  };
  assert.equal(await deliverBookingSms(db, config, providers), 0, "off unless switched on (the console login code)");
  const on = { ...config, bookingSms: true };
  const error = console.error;
  console.error = () => {};
  try {
    assert.equal(await deliverBookingSms(db, on, providers), 0, "a refused SMS");
  } finally {
    console.error = error;
  }
  const row = (await db.query(`SELECT attempts, sent_at, last_error FROM ${SCHEMA}.booking_sms WHERE job_card_id = $1`, [state.bookingId])).rows[0];
  assert.equal(row.attempts, 1);
  assert.equal(row.sent_at, null);
  assert.match(row.last_error, /did not send/);
  assert.equal(await deliverBookingSms(db, on, providers), 0, "it waits before trying again");
  refuse = false;
  await db.query(`UPDATE ${SCHEMA}.booking_sms SET next_attempt_at = now()`);
  assert.equal(await deliverBookingSms(db, on, providers), 1);
  assert.equal(texts.length, 1);
  assert.equal(texts[0].number, String(Number(state.number.slice(-6))), "BS-2026-000001 -> 1");
  assert.match(texts[0].phone, /^\+91\d{10}$/);
  assert.ok(texts[0].hours >= 1 && texts[0].hours <= 48, `hours ${texts[0].hours}`);
  assert.equal(await deliverBookingSms(db, on, providers), 0, "never twice");
  assert.equal(await deliverBookingSms(db, { ...on, BOOKING_SMS_HOURS: "2" }, providers), 0);
  assert.equal(texts.length, 1);
});

type WhatsApp = { phone: string; campaign: string; userName: string; params: string[] };
const whatsappTo = (sent: WhatsApp[]) => ({ ...createProviders(config), whatsapp: { send: async (phone: string, campaign: string, userName: string, params: string[]) => void sent.push({ phone, campaign, userName, params }) } });

test("the booking WhatsApp goes once when it is booked: name, day and time, bike, services, pickup", async () => {
  const sent: WhatsApp[] = [];
  assert.equal(await deliverBookingWhatsapp(db, config, whatsappTo(sent)), 0, "off without the SmartPing key");
  const on = { ...config, bookingWhatsapp: true };
  assert.equal(await deliverBookingWhatsapp(db, on, whatsappTo(sent)), 1);
  assert.equal(sent[0].campaign, "app_booking_confirmed");
  assert.match(sent[0].phone, /^\+91\d{10}$/);
  assert.equal(sent[0].userName, "Ravi Kumar");
  assert.equal(sent[0].params.length, 5);
  assert.equal(sent[0].params[0], "Ravi Kumar");
  assert.match(sent[0].params[1], /^[A-Z][a-z]{2} \d{1,2} [A-Z][a-z]{2}, 3–4 PM$/, "tomorrow(14) is 09:30 UTC = 3 PM in India");
  assert.equal(sent[0].params[2], "Bajaj Pulsar 150 KA17AB1234");
  assert.match(sent[0].params[3], /General service/);
  assert.equal(sent[0].params[4], "We pick up your bike from your address");
  assert.equal(await deliverBookingWhatsapp(db, on, whatsappTo(sent)), 0, "never twice");
  assert.equal(sent.length, 1);
});

test("integration API needs a key", async () => {
  assert.equal((await call("GET", "/integration/v1/job-cards", { key: null })).status, 401);
  assert.equal((await call("GET", "/integration/v1/job-cards", { key: "wrong-key-wrong-key-wrong" })).status, 401);
});

test("workshop moves the job through the bay and the camera follows it", async () => {
  await call("PUT", "/integration/v1/bays/BAY-03", { body: { name: "Bay 03", cameraStreamUrl: `${upstreamUrl}/cam/bay03/index.m3u8` } });
  const assigned = await call("PATCH", `/integration/v1/job-cards/${state.number}/assignment`, {
    body: { bayCode: "BAY-03", mechanicCode: "MEC-RAHUL", riderCode: "RID-ARJUN", odometerKm: 18240 },
  });
  assert.equal(assigned.status, 200, JSON.stringify(assigned.data));
  assert.equal(assigned.data.mechanic.name, "Rahul M.");

  assert.equal((await call("GET", `/v1/bookings/${state.bookingId}/camera`, { token: state.token })).status, 409, "no camera before the bike is in");

  for (const status of ["rider_assigned", "picked_up", "at_workshop", "in_service"]) {
    const res = await call("PUT", `/integration/v1/job-cards/${state.number}/status`, { body: { status } });
    assert.equal(res.status, 200, JSON.stringify(res.data));
  }
  const back = await call("PUT", `/integration/v1/job-cards/${state.number}/status`, { body: { status: "booked" } });
  assert.equal(back.status, 409, "moving backwards needs force");

  const booking = await call("GET", `/v1/bookings/${state.bookingId}`, { token: state.token });
  assert.equal(booking.data.stage, 4);
  assert.equal(booking.data.cameraAvailable, true);
  assert.deepEqual(booking.data.timeline.map((t: Json) => t.status), ["booked", "rider_assigned", "picked_up", "at_workshop", "in_service"]);

  const camera = await call("GET", `/v1/bookings/${state.bookingId}/camera`, { token: state.token });
  assert.equal(camera.status, 200);
  const path = new URL(camera.data.playbackUrl).pathname;
  const playlist = await app.request(path);
  assert.equal(playlist.status, 200);
  assert.match(await playlist.text(), /seg1\.ts/);
  const segment = await app.request(path.replace("index.m3u8", "seg1.ts"));
  assert.equal(await segment.text(), "segment");
  assert.notEqual((await app.request(path.replace("index.m3u8", "..%2F..%2Fhook"))).status, 200, "cannot escape the stream directory");
  assert.equal((await app.request("/v1/camera/not-a-token/index.m3u8")).status, 403);
});

test("extra parts need the customer's approval", async () => {
  for (const [partName, amount] of [["Front brake pads", 650], ["Chain clean and tension", 199]] as const) {
    const res = await call("POST", `/integration/v1/job-cards/${state.number}/extras`, { body: { partName, amount, note: "Worn", raisedByLabel: "Amit, Bay 03" } });
    assert.equal(res.status, 201, JSON.stringify(res.data));
  }
  const booking = await call("GET", `/v1/bookings/${state.bookingId}`, { token: state.token });
  const [pads, chain] = booking.data.extras;
  assert.equal(pads.status, "pending");

  const closedEarly = await call("POST", `/integration/v1/job-cards/${state.number}/close`, { body: {} });
  assert.equal(closedEarly.status, 409, "cannot close with undecided parts");

  await call("POST", `/v1/bookings/${state.bookingId}/extras/${pads.id}/decision`, { token: state.token, body: { approve: true } });
  const decided = await call("POST", `/v1/bookings/${state.bookingId}/extras/${chain.id}/decision`, { token: state.token, body: { approve: false } });
  assert.deepEqual(decided.data.extras.map((e: Json) => e.status), ["approved", "declined"]);
  assert.equal((await call("POST", `/v1/bookings/${state.bookingId}/extras/${chain.id}/decision`, { token: state.token, body: { approve: true } })).status, 409);

  const bill = await call("GET", `/v1/bookings/${state.bookingId}/bill`, { token: state.token });
  assert.equal(bill.data.taxable, 1999);
  assert.equal(bill.data.total, 1999 + 360);

  await call("POST", `/integration/v1/job-cards/${state.number}/media`, { body: { kind: "note", caption: "Pads replaced, test ride done" } });
});

test("closing issues the invoice; wallet plus UPI pays it", async () => {
  const closed = await call("POST", `/integration/v1/job-cards/${state.number}/close`, { body: {} });
  assert.equal(closed.status, 200, JSON.stringify(closed.data));
  assert.equal(closed.data.status, "job_closed");
  assert.ok(closed.data.invoiceId);

  const bill = await call("GET", `/v1/bookings/${state.bookingId}/bill`, { token: state.token });
  assert.equal(bill.data.kind, "due");
  assert.equal(bill.data.total, 2359);

  const me = await call("GET", "/v1/me", { token: state.token });
  await call("POST", `/integration/v1/customers/${me.data.id}/wallet`, { body: { amount: 100, kind: "cashback", title: "Goodwill credit" } });
  assert.equal((await call("POST", `/v1/bookings/${state.bookingId}/pay`, { token: state.token, body: { walletAmount: 500, method: "upi" } })).status, 400, "cannot spend more than the wallet");

  const paid = await call("POST", `/v1/bookings/${state.bookingId}/pay`, { token: state.token, body: { walletAmount: 100, method: "upi" } });
  assert.equal(paid.status, 200, JSON.stringify(paid.data));
  assert.equal(paid.data.invoice.status, "open");
  assert.equal(paid.data.invoice.walletAmount, 100);
  assert.equal(paid.data.pendingPayment.amount, 2259);

  const confirmed = await call("PUT", `/integration/v1/payments/${paid.data.pendingPayment.id}`, { body: { status: "succeeded", providerReference: "UPI-523418907211" } });
  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.data.status, "paid");
  assert.equal(confirmed.data.balanceDue, 0);
  assert.equal(confirmed.data.number, state.number.replace("BS-", "INV-"));

  const invoices = await call("GET", "/v1/invoices", { token: state.token });
  assert.equal(invoices.data.length, 1);
  assert.equal((await call("GET", "/v1/wallet", { token: state.token })).data.balance, 0);
});

test("delivery pays both sides of the referral and the review goes to the CRM", async () => {
  const delivered = await call("PUT", `/integration/v1/job-cards/${state.number}/status`, { body: { status: "delivered" } });
  assert.equal(delivered.status, 200);
  assert.equal((await call("GET", "/v1/wallet", { token: state.token })).data.balance, 200);
  assert.equal((await call("GET", "/v1/wallet", { token: state.referrer.accessToken })).data.balance, 200);
  const referral = await call("GET", "/v1/referral", { token: state.referrer.accessToken });
  assert.equal(referral.data.referrals[0].status, "rewarded");

  const vehicle = await call("GET", `/v1/vehicles/${state.vehicleId}`, { token: state.token });
  assert.equal(vehicle.data.odometerKm, 18240, "odometer recorded at intake is copied on delivery");

  const review = { stars: 5, tags: ["On time"], workVotes: { "General service": "up" }, staffVote: "up", followUpInterests: ["Chain clean soon"] };
  assert.equal((await call("POST", `/v1/bookings/${state.bookingId}/review`, { token: state.token, body: review })).status, 201);
  assert.equal((await call("POST", `/v1/bookings/${state.bookingId}/review`, { token: state.token, body: review })).status, 409);

  const history = await call("GET", `/v1/vehicles/${state.vehicleId}/history`, { token: state.token });
  assert.equal(history.data[0].status, "delivered");
});

test("notifications follow the job", async () => {
  const list = await call("GET", "/v1/notifications", { token: state.token });
  assert.ok(list.data.unread >= 6, `unread ${list.data.unread}`);
  assert.ok(list.data.items.some((n: Json) => n.targetScreen === "Part approval"));
  await call("POST", "/v1/notifications/read", { token: state.token, body: {} });
  assert.equal((await call("GET", "/v1/notifications", { token: state.token })).data.unread, 0);
});

test("events are ordered, pullable and delivered as signed webhooks", async () => {
  const page = await call("GET", "/integration/v1/events?limit=500");
  const types: string[] = page.data.items.map((e: Json) => e.type);
  for (const type of ["customer.created", "vehicle.created", "booking.created", "job_card.assigned", "job_card.status_changed", "job_card.extra_raised",
    "job_card.extra_decided", "job_card.closed", "payment.pending", "payment.succeeded", "invoice.paid", "referral.rewarded", "review.submitted"]) {
    assert.ok(types.includes(type), `missing ${type}`);
  }
  assert.ok(types.indexOf("booking.created") < types.indexOf("job_card.closed"));
  const filtered = await call("GET", "/integration/v1/events?types=invoice.paid");
  assert.equal(filtered.data.items.length, 1);
  const closed = page.data.items.find((e: Json) => e.type === "job_card.closed");
  assert.equal(closed.payload.invoice.gstAmount, 360);
  const invoice = await call("GET", `/integration/v1/invoices/${closed.payload.invoice.id}`);
  assert.equal(invoice.data.status, "paid");

  while ((await deliverWebhooks(db, config)) > 0);
  assert.equal(received.length, page.data.items.length);
  const first = received[0];
  const [t, v1] = String(first.headers["x-bikesurgeon-signature"]).split(",").map((part) => part.split("=")[1]);
  assert.equal(v1, createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${first.body}`).digest("hex"));
  assert.equal(JSON.parse(first.body).type, "customer.created");
});

test("pull sync, ID mapping and walk-in bookings", async () => {
  const jobs = await call("GET", "/integration/v1/job-cards?limit=1");
  assert.equal(jobs.data.items.length, 1);
  assert.ok(jobs.data.nextUpdatedSince);

  const ref = await call("PUT", "/integration/v1/external-refs", { body: { entityType: "job_card", entityId: state.bookingId, system: "erp", externalId: "JC-88812" } });
  assert.equal(ref.status, 200);
  const found = await call("GET", "/integration/v1/external-refs?system=erp&externalId=JC-88812");
  assert.equal(found.data[0].entityId, state.bookingId);

  const walkIn = await call("POST", "/integration/v1/job-cards", {
    body: {
      source: "walk_in",
      customer: { phone: "9000000003", name: "Walk-in Rider" },
      vehicle: { registrationNumber: "KA17CD5678", make: "Honda", model: "Shine", bodyType: "commuter" },
      serviceIds: ["oil"],
      slotStart: tomorrow(9),
      slotEnd: tomorrow(10),
    },
  });
  assert.equal(walkIn.status, 201, JSON.stringify(walkIn.data));
  assert.equal(walkIn.data.source, "walk_in");
  assert.equal(walkIn.data.customer.name, "Walk-in Rider");

  const walkInRider = await signIn("9000000003");
  assert.equal(walkInRider.isNewCustomer, false, "the walk-in customer finds the booking when they install the app");
  const bookings = await call("GET", "/v1/bookings", { token: walkInRider.accessToken });
  assert.equal(bookings.data[0].number, walkIn.data.number);

  const customer = await call("GET", "/integration/v1/customers/9000000003");
  assert.equal(customer.data.vehicles[0].registrationNumber, "KA17CD5678");
});

test("a mechanic's wallet from the shop shows read only in the app", async () => {
  const mech = await signIn("9000000077");
  const none = await call("GET", "/v1/mechanic-wallet", { token: mech.accessToken });
  assert.equal(none.status, 200);
  assert.deepEqual([none.data.active, none.data.status, none.data.balance], [false, "none", 0]);

  assert.equal((await call("PUT", "/integration/v1/mechanic-wallets/9000000077", { key: null, body: { status: "verified", balance: 1 } })).status, 401, "needs the key");
  const entries = [
    { at: "2026-12-03T11:20:00+05:30", kind: "use", title: "Parts bought", amount: -100, slip: "", bill: "BP-0042" },
    { at: "2026-12-03T10:15:00+05:30", kind: "credit", title: "Discount from a customer bill", amount: 177, slip: "MW-0001", bill: "BP-0041" },
  ];
  const put = await call("PUT", "/integration/v1/mechanic-wallets/919000000077", { body: { name: "Test Mechanic", shop: "Test Garage", status: "verified", balance: 77, entries } });
  assert.equal(put.status, 200, JSON.stringify(put.data));
  let wallet = await call("GET", "/v1/mechanic-wallet", { token: mech.accessToken });
  assert.deepEqual([wallet.data.active, wallet.data.status, wallet.data.balance, wallet.data.shop], [true, "verified", 77, "Test Garage"]);
  assert.equal(wallet.data.entries.length, 2);
  assert.equal(wallet.data.entries[1].slip, "MW-0001");
  assert.equal(wallet.data.entries[0].amount, -100);

  // every change replaces the whole wallet; another customer never sees it; bad input is refused
  assert.equal((await call("PUT", "/integration/v1/mechanic-wallets/9000000077", { body: { name: "Test Mechanic", shop: "Test Garage", status: "blocked", balance: 0, entries: [] } })).status, 200);
  wallet = await call("GET", "/v1/mechanic-wallet", { token: mech.accessToken });
  assert.deepEqual([wallet.data.status, wallet.data.balance, wallet.data.entries.length], ["blocked", 0, 0]);
  assert.equal((await call("GET", "/v1/mechanic-wallet", { token: state.token })).data.active, false);
  assert.equal((await call("PUT", "/integration/v1/mechanic-wallets/12345", { body: { status: "verified", balance: 0 } })).status, 400);
  assert.equal((await call("PUT", "/integration/v1/mechanic-wallets/9000000077", { body: { status: "rich", balance: 0 } })).status, 400);
  assert.equal((await call("GET", "/v1/mechanic-wallet")).status, 401);
});

test("cancelling and deleting an account", async () => {
  const rider = await signIn("9000000004");
  const vehicle = await call("POST", "/v1/vehicles", { token: rider.accessToken, body: { registrationNumber: "KA17EF0001", make: "TVS", model: "Jupiter", bodyType: "scooter" } });
  const booking = await call("POST", "/v1/bookings", {
    token: rider.accessToken,
    body: { vehicleId: vehicle.data.id, serviceIds: ["wash"], mode: "visit", slotStart: tomorrow(11), slotEnd: tomorrow(12) },
  });
  assert.equal((await call("DELETE", "/v1/me", { token: rider.accessToken })).status, 400, "open bookings block deletion");
  const sent: WhatsApp[] = [];
  const on = { ...config, bookingWhatsapp: true };
  await deliverBookingWhatsapp(db, on, whatsappTo(sent));
  const booked = sent.filter((m) => m.phone === "+919000000004");
  assert.equal(booked.length, 1);
  assert.equal(booked[0].campaign, "app_booking_confirmed");
  assert.deepEqual(booked[0].params.slice(2), ["TVS Jupiter KA17EF0001", "Foam wash", "You bring your bike to the workshop"]);
  assert.equal(booked[0].params[0], "Customer", "no name yet");
  const cancelled = await call("POST", `/v1/bookings/${booking.data.id}/cancel`, { token: rider.accessToken, body: { reason: "Plans changed" } });
  assert.equal(cancelled.data.status, "cancelled");
  await deliverBookingWhatsapp(db, on, whatsappTo(sent));
  const gone = sent.filter((m) => m.phone === "+919000000004" && m.campaign === "app_booking_cancelled");
  assert.equal(gone.length, 1);
  assert.deepEqual(gone[0].params, ["Customer", booked[0].params[1], "TVS Jupiter KA17EF0001"]);
  assert.match(gone[0].params[1], /, 12–1 PM$/, "tomorrow(11) is 06:30 UTC = 12 noon in India");
  await deliverBookingWhatsapp(db, on, whatsappTo(sent));
  assert.equal(sent.filter((m) => m.phone === "+919000000004").length, 2, "each message once");
  const texts: string[] = [];
  const providers = { ...createProviders(config), bookingSms: { send: async (_phone: string, number: string) => void texts.push(number) } };
  await deliverBookingSms(db, { ...config, bookingSms: true }, providers);
  assert.ok(!texts.includes(String(Number(booking.data.number.slice(-6)))), "a booking cancelled before its SMS gets none");
  const sms = (await db.query(`SELECT sent_at, last_error FROM ${SCHEMA}.booking_sms WHERE job_card_id = $1`, [booking.data.id])).rows[0];
  assert.ok(sms.sent_at && /cancelled/.test(sms.last_error), JSON.stringify(sms));
  assert.equal((await call("DELETE", "/v1/me", { token: rider.accessToken })).status, 200);
  assert.equal((await call("POST", "/v1/auth/refresh", { body: { refreshToken: rider.refreshToken } })).status, 401);
  // the bike leaves the deleted garage: its next owner can add it
  const bike = (await db.query(`SELECT archived_at FROM ${SCHEMA}.vehicles WHERE id = $1`, [vehicle.data.id])).rows[0];
  assert.ok(bike.archived_at, "archived");
  const next = await signIn("9000000005");
  const again = await call("POST", "/v1/vehicles", { token: next.accessToken, body: { registrationNumber: "KA17EF0001", make: "TVS", model: "Jupiter", bodyType: "scooter" } });
  assert.equal(again.status, 201, JSON.stringify(again.data));
});

test("store pages, and the reviewers' login whose bookings send nothing and stay in the app", async () => {
  for (const [path, text] of [["/privacy", "Privacy Policy"], ["/terms", "Terms of Use"], ["/support", "Help with the Bike Surgeon app"], ["/delete-account", "Delete your Bike Surgeon account"]]) {
    const res = await app.request(path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get("content-type") ?? "", /text\/html/);
    assert.ok((await res.text()).includes(text), path);
  }
  assert.match((await app.request("/pages/style.css")).headers.get("content-type") ?? "", /text\/css/);
  assert.equal((await app.request("/pages/logo.svg")).headers.get("content-type"), "image/svg+xml");

  assert.equal((await call("POST", "/v1/auth/otp/request", { body: { phone: "90000 00009" } })).status, 200);
  assert.equal((await call("POST", "/v1/auth/otp/verify", { body: { phone: "9000000009", code: "4719" } })).status, 401, "not the development code");
  assert.equal((await call("POST", "/v1/auth/otp/request", { body: { phone: "9000000009" } })).status, 200);
  const reviewer = await call("POST", "/v1/auth/otp/verify", { body: { phone: "9000000009", code: "2468" } });
  assert.equal(reviewer.status, 200, JSON.stringify(reviewer.data));
  const token = reviewer.data.accessToken;
  const bike = await call("POST", "/v1/vehicles", { token, body: { registrationNumber: "KA17RV0009", make: "Honda", model: "Activa 6G", bodyType: "scooter" } });
  const booking = await call("POST", "/v1/bookings", { token, body: { vehicleId: bike.data.id, serviceIds: ["wash"], mode: "visit", slotStart: tomorrow(16), slotEnd: tomorrow(17) } });
  assert.equal(booking.status, 201, JSON.stringify(booking.data));
  const sent: WhatsApp[] = [];
  await deliverBookingWhatsapp(db, { ...config, bookingWhatsapp: true }, whatsappTo(sent));
  const texts: string[] = [];
  await deliverBookingSms(db, { ...config, bookingSms: true }, { ...createProviders(config), bookingSms: { send: async (phone: string) => void texts.push(phone) } });
  assert.ok(!sent.some((m) => m.phone === "+919000000009") && !texts.includes("+919000000009"), "nothing sent to the reviewers' number");
  const queued = await db.query(
    `SELECT (SELECT count(*) FROM ${SCHEMA}.booking_sms WHERE job_card_id = $1) + (SELECT count(*) FROM ${SCHEMA}.booking_whatsapp WHERE job_card_id = $1) AS n`,
    [booking.data.id],
  );
  assert.equal(Number(queued.rows[0].n), 0);
});

test("a car, an auto or a truck number can't be added (the RC says so); a bike can; a lookup in trouble never blocks; a bike can be removed and added again (Sam 11 Dec)", async () => {
  const answers: Record<string, Partial<VehicleLookupResult> | Error> = {
    KA51CA0001: { wheels: 4, vehicleClass: "Motor Car(LMV)", make: "Hyundai", model: "I20 Asta" },
    KA51AU0002: { wheels: 3, vehicleClass: "3WT", make: "Bajaj", model: "RE Compact 4S" },
    KA51TR0006: { wheels: 4, vehicleClass: "Goods Carrier(HGV)", make: null, model: null },
    KA51BK0003: { wheels: 2, vehicleClass: "M-Cycle/Scooter(2WN)", make: "Honda", model: "Activa 6G" },
    KA51NO0004: { wheels: null, vehicleClass: null, make: "Hero", model: "Splendor Plus" },
    KA51ER0005: new AppError(502, "upstream_failed", "Vehicle lookup answered 500"),
  };
  const asked: string[] = [];
  const lookup = async (plate: string): Promise<VehicleLookupResult | null> => {
    asked.push(plate);
    const answer = answers[plate];
    if (answer instanceof Error) throw answer;
    if (!answer) return null;
    return { registrationNumber: plate, make: null, model: null, bodyType: null, colourName: null, makeYear: null, chassisLast4: null, wheels: null, vehicleClass: null, ...answer };
  };
  const rcApp = createApp({ db, config, providers: { ...createProviders(config), vehicleLookup: { lookup } } });
  const { accessToken } = await signIn("9000000061");
  const add = async (registrationNumber: string, make = "Honda", model = "Activa 6G") => {
    const response = await rcApp.request("/v1/vehicles", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ registrationNumber, make, model, bodyType: "scooter" }),
    });
    return { status: response.status, data: (await response.json()) as Json };
  };

  const car = await add("KA 51 CA 0001", "Hyundai", "I20 Asta");
  assert.equal(car.status, 422);
  assert.equal(car.data.error.code, "not_two_wheeler");
  assert.match(car.data.error.message, /four-wheeler number/);
  const typedByHand = await add("KA51CA0001", "Honda", "Activa 6G");
  assert.equal(typedByHand.status, 422, "a bike typed by hand for a car's number is refused too: the RC decides");
  assert.match((await add("KA51AU0002")).data.error.message, /three-wheeler number/);
  assert.equal((await add("KA51TR0006")).status, 422, "a truck whose make and model the RC does not name");
  const bike = await add("KA51BK0003");
  assert.equal(bike.status, 201, JSON.stringify(bike.data));
  assert.equal((await add("KA51NO0004", "Hero", "Splendor Plus")).status, 201, "the RC does not say: added as before");
  assert.equal((await add("KA51ER0005")).status, 201, "the lookup failed: added as before");
  assert.equal((await add("KA51XX0007")).status, 201, "a number the RC does not know: added as before");
  assert.deepEqual(asked, ["KA51CA0001", "KA51CA0001", "KA51AU0002", "KA51TR0006", "KA51BK0003", "KA51NO0004", "KA51ER0005", "KA51XX0007"]);

  const lookedUp = await rcApp.request("/v1/vehicles/lookup", {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${accessToken}` }, body: JSON.stringify({ registrationNumber: "KA51CA0001" }),
  });
  assert.equal(lookedUp.status, 200);
  const shown = (await lookedUp.json()) as Json;
  assert.deepEqual([shown.wheels, shown.vehicleClass], [4, "Motor Car(LMV)"], "the app is told what the RC says");

  // remove a bike: it leaves the garage for good, and the same number can be added again later
  const remove = await call("DELETE", `/v1/vehicles/${bike.data.id}`, { token: accessToken });
  assert.equal(remove.status, 200);
  const left = await call("GET", "/v1/vehicles", { token: accessToken });
  assert.ok(!left.data.some((vehicle: Json) => vehicle.id === bike.data.id));
  assert.equal((await call("DELETE", `/v1/vehicles/${bike.data.id}`, { token: accessToken })).status, 404);
  assert.equal((await add("KA51BK0003")).status, 201, "added again");
});

test("db:check reports a missing column", async () => {
  await db.query(`ALTER TABLE ${SCHEMA}.reviews DROP COLUMN note`);
  const run = promisify(execFile);
  const result = await run("npx", ["tsx", "scripts/check-schema.ts"], { cwd: BACKEND_ROOT, env: { ...process.env, DB_SCHEMA: SCHEMA } }).then(
    () => ({ code: 0, stdout: "" }),
    (error: { code: number; stdout: string }) => ({ code: error.code, stdout: error.stdout }),
  );
  assert.equal(result.code, 1);
  assert.match(result.stdout, /MISSING COLUMNS reviews: note/);
});
