/** The SMS gateway (Renflair) and the address map's place names, with stand-in servers. No database needed. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "../src/config.js";
import { createProviders } from "../src/providers.js";
import { placeName, searchPlaces } from "../src/services/geo.js";

const base = { DATABASE_URL: "postgres://x@localhost/x", JWT_SECRET: "sms-geo-secret-sms-geo-secret-1234567" };

test("Renflair: the code goes as GET V1.php?API=&PHONE=&OTP=, a failed answer is an error, the key is never shown", async () => {
  const config = loadConfig({ ...base, OTP_PROVIDER: "renflair", RENFLAIR_API_KEY: "abc123KEY", RENFLAIR_URL: "https://sms.example.test/V1.php" });
  const asked: string[] = [];
  let answer: Record<string, string> = { status: "SUCCESS", message: "SMS sent" };
  const fetcher = (async (url: Parameters<typeof fetch>[0]) => {
    asked.push(String(url));
    return new Response(JSON.stringify(answer), { status: 200 });
  }) as typeof fetch;
  const providers = createProviders(config, fetcher);
  await providers.otp.send("+919876543210", "0482", "sms");
  assert.equal(asked[0], "https://sms.example.test/V1.php?API=abc123KEY&PHONE=9876543210&OTP=0482");
  await providers.otp.send("+919876543210", "1111", "whatsapp");
  assert.match(asked[1], /PHONE=9876543210&OTP=1111$/, "a WhatsApp ask gets the code by SMS");
  answer = { status: "FAILED", message: "Invalid API key abc123KEY" };
  const logged: string[] = [];
  const error = console.error;
  console.error = (line: string) => void logged.push(line);
  try {
    await assert.rejects(providers.otp.send("+919876543210", "2222", "sms"), (e: Error & { code?: string; status?: number }) => e.code === "sms_failed" && e.status === 502);
  } finally {
    console.error = error;
  }
  assert.ok(logged.length === 1 && !logged[0].includes("abc123KEY"), logged.join("\n"));
});

test("Renflair needs its key", () => {
  assert.throws(() => loadConfig({ ...base, OTP_PROVIDER: "renflair" }), /RENFLAIR_API_KEY/);
});

test("the booking SMS: GET V7.php?API=&PHONE=&OID=&HOUR=, on by itself with the Renflair login SMS, a refused answer is an error without the key", async () => {
  const on = loadConfig({ ...base, OTP_PROVIDER: "renflair", RENFLAIR_API_KEY: "abc123KEY", RENFLAIR_BOOKING_URL: "https://sms.example.test/V7.php" });
  assert.equal(on.bookingSms, true);
  assert.equal(on.BOOKING_SMS_HOURS, "slot");
  assert.equal(loadConfig({ ...base, OTP_PROVIDER: "renflair", RENFLAIR_API_KEY: "abc123KEY", BOOKING_SMS: "off" }).bookingSms, false);
  assert.equal(loadConfig(base).bookingSms, false, "the console login code: no booking SMS");
  assert.throws(() => loadConfig({ ...base, BOOKING_SMS: "renflair" }), /RENFLAIR_API_KEY/);
  assert.throws(() => loadConfig({ ...base, BOOKING_SMS_HOURS: "soon" }), /BOOKING_SMS_HOURS/);
  const asked: string[] = [];
  let answer: Record<string, string> = { status: "SUCCESS", message: "SMS sent" };
  const fetcher = (async (url: Parameters<typeof fetch>[0]) => {
    asked.push(String(url));
    return new Response(JSON.stringify(answer), { status: 200 });
  }) as typeof fetch;
  await createProviders(on, fetcher).bookingSms.send("+919876543210", "5678", 17);
  assert.equal(asked[0], "https://sms.example.test/V7.php?API=abc123KEY&PHONE=9876543210&OID=5678&HOUR=17");
  answer = { status: "FAILED", message: "Invalid API key abc123KEY" };
  await assert.rejects(createProviders(on, fetcher).bookingSms.send("+919876543210", "5679", 2), (e: Error) => /did not send/.test(e.message) && !e.message.includes("abc123KEY"));
  await createProviders(loadConfig(base), fetcher).bookingSms.send("+919876543210", "1", 1);
  assert.equal(asked.length, 2, "off: nothing is asked");
});

test("place names: the pin's area and line, search near the map, answers kept for the next ask", async () => {
  const config = loadConfig({ ...base, GEOCODER_URL: "https://geo.example.test" });
  const asked: string[] = [];
  const fetcher = (async (url: Parameters<typeof fetch>[0], init?: RequestInit) => {
    asked.push(String(url));
    assert.match(String((init?.headers as Record<string, string>)["user-agent"]), /^BikeSurgeonApp\//);
    if (String(url).includes("/reverse")) {
      return Response.json({ name: "Bapuji School", address: { road: "2nd Main Road", neighbourhood: "Vidyanagar", city: "Davangere", postcode: "577005" } });
    }
    return Response.json([{ lat: "14.4651", lon: "75.9213", name: "Vidyanagar", display_name: "Vidyanagar, Davangere, Karnataka, 577005, India",
      address: { suburb: "Vidyanagar", city: "Davangere", postcode: "577005" } }]);
  }) as typeof fetch;
  const here = await placeName(config, 14.46512, 75.92131, fetcher);
  assert.deepEqual(here, { area: "Vidyanagar", line: "Bapuji School, 2nd Main Road, Vidyanagar, Davangere, 577005", city: "Davangere", postcode: "577005" });
  await placeName(config, 14.46512, 75.92131, fetcher);
  assert.equal(asked.length, 1, "the same spot is not asked twice");
  assert.match(asked[0], /\/reverse\?format=jsonv2&lat=14\.465120&lon=75\.921310/);
  const found = await searchPlaces(config, "vidyanagar", { latitude: 14.46, longitude: 75.92 }, fetcher);
  assert.equal(found[0].name, "Vidyanagar");
  assert.equal(found[0].latitude, 14.4651);
  assert.match(asked[1], /\/search\?.*countrycodes=in/);
  assert.match(asked[1], /viewbox=/);
  assert.deepEqual(await searchPlaces(loadConfig({ ...base, GEOCODER: "off" }), "vidyanagar", null, fetcher), []);
});
