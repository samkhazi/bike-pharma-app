/**
 * My Garage's real bike photo (Sam, 6 Dec 2026): found once on BikeWale, cut out of its white studio background, kept in the
 * database and given to every customer with the same bike without asking BikeWale again. A stand-in BikeWale answers here
 * with a drawn studio photo. Also the RC lookup: the customer goes to the panel with the number. Uses schema bs_photos.
 */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { createApp } from "../src/app.js";
import { cutOut, pickColour, rankPages } from "../src/bikewale.js";
import { loadConfig } from "../src/config.js";
import { createPool, one } from "../src/db.js";
import { migrate, seed } from "../src/migrations.js";
import { createProviders } from "../src/providers.js";

const SCHEMA = "bs_photos";
type Json = Record<string, any>;

/** A studio photo: a red bike with spoked wheels on white, its soft grey shadow under it. */
const studioPhoto = () =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">
      <defs><radialGradient id="s"><stop offset="0" stop-color="#8c8c8c"/><stop offset="1" stop-color="#ffffff"/></radialGradient></defs>
      <rect width="640" height="360" fill="#ffffff"/>
      <ellipse cx="320" cy="306" rx="240" ry="18" fill="url(#s)"/>
      <g fill="none" stroke="#141414"><circle cx="170" cy="240" r="60" stroke-width="16"/><circle cx="470" cy="240" r="60" stroke-width="16"/>
      <path d="M170 180 V300 M110 240 H230 M470 180 V300 M410 240 H530" stroke-width="5"/></g>
      <path d="M170 240 L260 150 L420 140 L470 240 L380 230 L250 235 Z" fill="#b01818"/>
      <rect x="250" y="120" width="140" height="28" rx="10" fill="#202020"/>
    </svg>`),
  ).jpeg({ quality: 90 }).toBuffer();

const asked: string[] = [];
/** The asks that went to BikeWale (Add vehicle also asks the RC lookup first, Sam 11 Dec: no cars). */
const bikewale = () => asked.filter((path) => path !== "/lookup").length;
let site = "";
let lookups: URLSearchParams[] = [];
const fake: Server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://x");
  asked.push(url.pathname);
  const send = (status: number, body: string | Buffer, type = "text/html") => void res.writeHead(status, { "content-type": type }).end(body);
  const img = `${site}/img`;
  if (url.pathname === "/lookup") {
    lookups.push(url.searchParams);
    if (req.headers.authorization !== `Bearer ${"t".repeat(48)}`) return send(403, "{}", "application/json");
    if (url.searchParams.get("registration") === "KA01ZZ9999") return send(429, '{"error":"cap"}', "application/json");
    if (url.searchParams.get("registration") === "KA05CA0001")
      return send(200, JSON.stringify({ registrationNumber: "KA05CA0001", make: "Hyundai", model: "I20 Asta", colourName: "White", makeYear: 2020, chassisLast4: "0001", wheels: 4, vehicleClass: "Motor Car(LMV)" }), "application/json");
    return send(200, JSON.stringify({ registrationNumber: "KA05MN4321", make: "Royal Enfield", model: "Classic 350", colourName: "Chrome Red", makeYear: 2022, chassisLast4: "4321" }), "application/json");
  }
  if (url.pathname === "/royalenfield-bikes/")
    return send(200, `<html><script>var m=[{"modelName":"Himalayan 450","modelMaskingName":"himalayan"},{"modelName":"Himalayan [2015-2023]","modelMaskingName":"himalayan-2015-2023"}]</script></html>`);
  if (url.pathname === "/royalenfield-bikes/himalayan-2015-2023/colours/")
    return send(200, `<script>window.s={"colors":[{"id":11,"name":"Gravel Grey","hexCode":"7a7a7a","imagePath":"${img}/664x374/n/gravel-side.jpg?q=80"},{"id":12,"name":"Granite Black","hexCode":"111111","imagePath":"${img}/664x374/n/black-side.jpg?q=80"}]}</script>`);
  if (url.pathname === "/royalenfield-bikes/himalayan-2015-2023/images/")
    return send(200, `<script id="initial-state" type="application/json">{"imageDetails":{"images":[{"path":"${img}/664x374/n/black-lf.jpg?q=80","tagName":"Left Front Three Quarter","colorId":12},{"path":"${img}/664x374/n/gravel-lf.jpg?q=80","tagName":"Left Front Three Quarter","colorId":11}]}}</script>`);
  if (url.pathname === "/img/1280x720/n/gravel-lf.jpg") return send(200, await studioPhoto(), "image/jpeg");
  if (url.pathname === "/honda-bikes/") return send(503, "busy");
  send(404, "not here");
});

let config: ReturnType<typeof loadConfig>;
let db: ReturnType<typeof createPool>;
let app: ReturnType<typeof createApp>;

async function call(method: string, path: string, token?: string, body?: unknown) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await app.request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const type = res.headers.get("content-type") ?? "";
  const raw = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, raw, data: (type.includes("json") && raw.length ? JSON.parse(raw.toString()) : {}) as Json };
}
async function signIn(phone: string) {
  assert.equal((await call("POST", "/v1/auth/otp/request", undefined, { phone })).status, 200);
  const res = await call("POST", "/v1/auth/otp/verify", undefined, { phone, code: "4719" });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data.accessToken as string;
}
const addBike = (token: string, registrationNumber: string, make: string, model: string, colourName: string | null, makeYear: number | null) =>
  call("POST", "/v1/vehicles", token, { registrationNumber, make, model, bodyType: "adventure", colourName, makeYear });
const pixels = async (webp: Buffer) => {
  const { data, info } = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, ...info };
};

before(async () => {
  site = await new Promise<string>((resolve) => fake.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(fake.address() as AddressInfo).port}`)));
  config = loadConfig({
    ...process.env,
    NODE_ENV: "test",
    DB_SCHEMA: SCHEMA,
    JWT_SECRET: "photos-secret-photos-secret-photos-12",
    OTP_PROVIDER: "console",
    OTP_DEV_CODE: "4719",
    PUBLIC_BASE_URL: "http://api.test",
    BIKE_PHOTOS: "bikewale",
    BIKEWALE_URL: site,
    BIKEWALE_IMAGE_URL: `${site}/img`,
    VEHICLE_LOOKUP_URL: `${site}/lookup`,
    VEHICLE_LOOKUP_TOKEN: "t".repeat(48),
  });
  db = createPool(config);
  app = createApp({ db, config, providers: createProviders(config) });
  await db.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await migrate(db, SCHEMA, () => {});
  await seed(db, SCHEMA, ["reference"], () => {});
});
after(async () => {
  await db.end();
  fake.close();
});

test("the cut-out: white background and the white between the spokes go, the bike and its soft shadow stay", async () => {
  const cut = await cutOut(await studioPhoto(), false);
  assert.ok(cut && cut.width <= 900 && cut.height <= 900);
  const { data, width, height } = await pixels(cut.image);
  const at = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  for (const [x, y] of [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]]) assert.equal(at(x, y), 0, "corners are see-through");
  let red = 0, white = 0, shadow = 0;
  for (let o = 0; o < data.length; o += 4) {
    const [r, g, b, a] = [data[o], data[o + 1], data[o + 2], data[o + 3]];
    if (a === 255 && r > 150 && g < 60 && b < 60) red++;
    if (a > 200 && Math.min(r, g, b) >= 240) white++;
    if (a > 20 && a < 200 && Math.max(r, g, b) < 40) shadow++;
  }
  assert.ok(red > 5000, `the red bike stays (${red})`);
  assert.ok(white < 60, `no white left, also not between the spokes (${white})`);
  assert.ok(shadow > 500, `the shadow stays, see-through (${shadow})`);
  const mirrored = await cutOut(await studioPhoto(), true);
  assert.equal(mirrored!.width, cut.width, "a front-right photo is mirrored to face left");
  const dark = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#3a3a3a" } }).jpeg().toBuffer();
  assert.equal(await cutOut(dark, false), null, "not a studio photo");
});

test("which page and which colour", () => {
  const pages = [{ slug: "himalayan", name: "Himalayan 450" }, { slug: "himalayan-2015-2023", name: "Himalayan [2015-2023]" }, { slug: "scram-411", name: "Scram 411" }];
  assert.equal(rankPages(pages, "Royal Enfield", "Himalayan", 2021)[0].slug, "himalayan-2015-2023", "the old generation for its years");
  assert.equal(rankPages(pages, "Royal Enfield", "Himalayan 450", 2024)[0].slug, "himalayan");
  assert.equal(rankPages(pages, "Royal Enfield", "Bullet Trials", 2021).length, 0);
  const cols = [{ id: 1, name: "Rock Red", hexCode: "a01010", imagePath: "" }, { id: 2, name: "Granite Black", hexCode: "151515", imagePath: "" }, { id: 3, name: "Gravel Grey", hexCode: "7a7a7a", imagePath: "" }];
  assert.deepEqual([pickColour(cols, "GRAVEL GREY").colour.id, pickColour(cols, "GRAVEL GREY").exact], [3, true]);
  assert.equal(pickColour(cols, "BLACK").colour.id, 2);
  assert.deepEqual([pickColour(cols, "N.A.").colour.id, pickColour(cols, "").exact], [1, false]);
});

test("a bike's photo is found once, kept, and given to the next customer with the same bike", async () => {
  const token = await signIn("9100000101");
  const added = await addBike(token, "KA01AB1234", "Royal Enfield", "Himalayan", "Gravel Grey", 2021);
  assert.equal(added.status, 201, JSON.stringify(added.data));
  const photo = await call("GET", `/v1/vehicles/${added.data.id}/photo`, token);
  assert.equal(photo.status, 200);
  assert.equal(photo.data.status, "ready");
  assert.match(photo.data.photoUrl, /^\/v1\/bike-photos\/[0-9a-f]{32}\.webp$/);
  const file = await call("GET", photo.data.photoUrl);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "image/webp");
  assert.match(file.headers.get("cache-control") ?? "", /immutable/);
  assert.equal(file.headers.get("access-control-allow-origin"), "*");
  assert.equal((await sharp(file.raw).metadata()).hasAlpha, true);
  assert.equal((await call("GET", "/v1/vehicles", token)).data[0].photoUrl, photo.data.photoUrl);
  const row = await one<Json>(db, `SELECT status, source_url, source_page, source_colour, exact_colour FROM ${SCHEMA}.bike_photos WHERE key = 'royal enfield|himalayan|gravel grey|2021'`);
  assert.deepEqual({ ...row, source_url: row!.source_url.replace(site, "") }, {
    status: "found", source_url: "/img/1280x720/n/gravel-lf.jpg?q=80", source_page: "royalenfield/himalayan-2015-2023", source_colour: "Gravel Grey", exact_colour: true,
  });

  const seen = bikewale();
  const other = await signIn("9100000102");
  const same = await addBike(other, "KA02CD5678", "royal enfield", "HIMALAYAN ", "gravel grey", 2021);
  assert.equal(same.data.photoUrl, photo.data.photoUrl, "the saved photo, at once");
  assert.equal((await call("GET", `/v1/vehicles/${same.data.id}/photo`, other)).data.photoUrl, photo.data.photoUrl);
  assert.equal(bikewale(), seen, "BikeWale was not asked again");
  assert.equal((await call("GET", "/v1/bike-photos/0123456789abcdef0123456789abcdef.webp")).status, 404);
  assert.equal((await call("GET", "/v1/bike-photos/..%2Fsecret")).status, 404);
  assert.equal((await call("GET", `/v1/vehicles/${added.data.id}/photo`, other)).status, 404, "only the owner's bike");
});

test("no photo: remembered; BikeWale not answering: not remembered, and asked again only later", async () => {
  const token = await signIn("9100000103");
  const bullet = await addBike(token, "KA03EF1111", "Royal Enfield", "Bullet Trials", "Red", 2020);
  assert.deepEqual((await call("GET", `/v1/vehicles/${bullet.data.id}/photo`, token)).data, { status: "none", photoUrl: null });
  assert.equal((await one<Json>(db, `SELECT status, why FROM ${SCHEMA}.bike_photos WHERE key = 'royal enfield|bullet trials|red|2020'`))?.why, "model not on BikeWale");

  const activa = await addBike(token, "KA03EF2222", "Honda", "Activa 6G", "Pearl White", 2022);
  assert.equal((await call("GET", `/v1/vehicles/${activa.data.id}/photo`, token)).data.status, "none");
  assert.equal(await one(db, `SELECT 1 FROM ${SCHEMA}.bike_photos WHERE make = 'Honda'`), undefined, "a busy BikeWale is not a missing photo");
  const before = asked.filter((path) => path === "/honda-bikes/").length;
  assert.equal((await call("GET", `/v1/vehicles/${activa.data.id}/photo`, token)).data.status, "none");
  assert.equal(asked.filter((path) => path === "/honda-bikes/").length, before, "waits before asking again");

  const seen = bikewale();
  const odd = await addBike(token, "KA03EF3333", "Lambretta", "LI 150", null, 1965);
  assert.equal((await call("GET", `/v1/vehicles/${odd.data.id}/photo`, token)).data.status, "none");
  assert.equal(bikewale(), seen, "a brand BikeWale does not have: nothing asked");
});

test("RC lookup: the customer goes with the number, a capped customer is told to type the details", async () => {
  const token = await signIn("9100000104");
  lookups = [];
  const found = await call("POST", "/v1/vehicles/lookup", token, { registrationNumber: "ka 05 mn 4321" });
  assert.equal(found.status, 200, JSON.stringify(found.data));
  assert.deepEqual(found.data, { registrationNumber: "KA05MN4321", make: "Royal Enfield", model: "Classic 350", bodyType: null, colourName: "Chrome Red", makeYear: 2022, chassisLast4: "4321", wheels: null, vehicleClass: null });
  assert.equal(lookups[0].get("registration"), "KA05MN4321");
  assert.match(lookups[0].get("who") ?? "", /^[0-9a-f-]{36}$/, "the customer's id goes along");
  const capped = await call("POST", "/v1/vehicles/lookup", token, { registrationNumber: "KA01ZZ9999" });
  assert.equal(capped.status, 429);
  assert.equal(capped.data.error.code, "too_many_lookups");
  // a car's number (Sam 11 Dec): the app is told it has 4 wheels, and Add vehicle refuses it; a capped lookup never blocks a bike
  const car = await call("POST", "/v1/vehicles/lookup", token, { registrationNumber: "KA05CA0001" });
  assert.deepEqual([car.status, car.data.wheels, car.data.vehicleClass], [200, 4, "Motor Car(LMV)"]);
  const refused = await addBike(token, "KA05CA0001", "Honda", "Activa 6G", null, 2020);
  assert.deepEqual([refused.status, refused.data.error.code], [422, "not_two_wheeler"]);
  assert.equal((await call("GET", "/v1/vehicles", token)).data.length, 0, "nothing was added");
  assert.equal((await addBike(token, "KA01ZZ9999", "Hero", "Splendor Plus", null, 2021)).status, 201, "the lookup was capped: added as before");
  // the lookup also started looking for the Classic 350's photo (this BikeWale has none): wait for it to finish
  for (let i = 0; i < 50 && !(await one(db, `SELECT 1 FROM ${SCHEMA}.bike_photos WHERE key = 'royal enfield|classic 350|chrome red|2022'`)); i++) await new Promise((r) => setTimeout(r, 50));
  assert.ok(await one(db, `SELECT 1 FROM ${SCHEMA}.bike_photos WHERE key = 'royal enfield|classic 350|chrome red|2022' AND status = 'none'`));
});
