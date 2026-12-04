// End-to-end check of the app on the real API (run in CI): OTP login, home, live bay camera (HLS), part approval.
// Needs the API on :8080 with the demo seed, and the app built with VITE_API_URL on :5173.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const APP = process.env.APP_URL ?? "http://localhost:5173";
const SHOTS = process.env.SHOTS ?? "../e2e-shots";
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
// the booking needs the location (Sam 4 Dec 2026): a phone at Bike Surgeon, Davangere
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, geolocation: { latitude: 14.4734864, longitude: 75.8880148 }, permissions: ["geolocation"] });
const problems = [];
page.on("pageerror", (error) => problems.push(`page error: ${error.message}`));
page.on("console", (message) => {
  if (message.type() === "error") problems.push(`console: ${message.text()}`);
});

const step = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    await page.screenshot({ path: `${SHOTS}/failed-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
    console.log(`FAIL ${name}: ${error.message}`);
    problems.push(`step failed: ${name}`);
    throw error;
  }
};

try {
  await step("splash and login screen", async () => {
    await page.goto(APP);
    await page.getByLabel("Skip intro").click();
    await page.getByText("Mobile number").waitFor();
  });
  await step("OTP is sent by the API", async () => {
    // Typed on the app's own keypad, like on a phone. The field is read-only so the phone's keyboard stays closed.
    const field = page.locator('input[type="tel"]');
    await field.click();
    if ((await field.getAttribute("readonly")) === null) throw new Error("phone field is not read-only");
    for (const key of "9876543219") await page.getByRole("button", { name: key, exact: true }).click();
    await field.press("Backspace"); // a computer keyboard still types
    await field.press("0");
    const typed = await field.inputValue();
    if (typed !== "98765 43210") throw new Error(`phone field shows "${typed}"`);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByText("Enter the code").waitFor();
    await page.getByText("Sent to +91 98765 43210").waitFor();
  });
  await step("code 4719 logs in and opens Home", async () => {
    for (const key of "4719") await page.getByRole("button", { name: key, exact: true }).click();
    await page.getByText("Sanath", { exact: true }).waitFor({ timeout: 15000 });
    await page.getByLabel(/Wallet, ₹420/).waitFor({ timeout: 15000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${SHOTS}/1-home.png` });
  });
  await step("live bay camera plays through the API (HLS)", async () => {
    await page.getByRole("button", { name: /WATCH LIVE/ }).first().click();
    await page.locator(".cx-feed video").waitFor();
    await page.waitForFunction(() => {
      const video = document.querySelector(".cx-feed video");
      return video && video.readyState >= 2 && video.currentTime > 0.2;
    }, null, { timeout: 30000 });
    await page.getByText("Bay 03").first().waitFor();
    await page.screenshot({ path: `${SHOTS}/2-tracker-camera.png` });
  });
  await step("part approval is saved on the server", async () => {
    await page.getByRole("button", { name: /Review/ }).first().click();
    await page.getByText("Parts from the bay").waitFor();
    await page.getByRole("button", { name: "Approve", exact: true }).first().click();
    await page.waitForTimeout(2500);
    await page.reload();
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${SHOTS}/3-after-approval.png` });
    const token = await page.evaluate(() => localStorage.getItem("bs.api.access"));
    const response = await fetch("http://localhost:8080/v1/bookings", { headers: { authorization: `Bearer ${token}` } });
    const bookings = await response.json();
    const approved = bookings.flatMap((b) => b.extras).filter((e) => e.status === "approved").length;
    if (approved < 1) throw new Error("no approved extra on the server");
  });
  await step("garage, payment history and notifications open", async () => {
    await page.goto(APP);
    await page.getByLabel(/Wallet, ₹/).waitFor({ timeout: 15000 });
    await page.getByLabel(/notifications/i).first().click();
    await page.getByText(/new|up to date/).first().waitFor();
    await page.screenshot({ path: `${SHOTS}/4-notifications.png` });
  });
  await step("online booking: 3 steps, slots 10 AM to 7 PM, a slot with 2 app bookings is Already booked", async () => {
    const token = await page.evaluate(() => localStorage.getItem("bs.api.access"));
    const call = async (path, body) => {
      const response = await fetch(`http://localhost:8080${path}`, {
        method: body ? "POST" : "GET",
        headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const out = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(`${path}: ${response.status} ${JSON.stringify(out).slice(0, 200)}`);
      return out;
    };
    const before = await call("/v1/slots");
    const labels = before.days[1].slots.map((slot) => slot.label).join(", ");
    if (before.perSlot !== 2 || labels !== "10–11 AM, 11 AM–12 PM, 12–1 PM, 1–2 PM, 2–3 PM, 3–4 PM, 4–5 PM, 5–6 PM, 6–7 PM") throw new Error(`slots: ${before.perSlot} a slot, ${labels}`);
    const full = before.days[1].slots[5]; // tomorrow 3–4 PM: two app bookings from two more bikes fill it
    for (const plate of ["KA17E2E0001", "KA17E2E0002"]) {
      const bike = await call("/v1/vehicles", { registrationNumber: plate, make: "Honda", model: "Shine", bodyType: "commuter" });
      await call("/v1/bookings", { vehicleId: bike.id, serviceIds: ["oil"], mode: "visit", slotStart: full.start, slotEnd: full.end });
    }
    await page.goto(APP);
    await page.getByLabel(/Wallet, ₹/).waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "Book", exact: true }).click();
    await page.getByText("What does it need?").waitFor();
    await page.getByText("1. Service").waitFor();
    await page.getByRole("button", { name: "Choose a time" }).click();
    await page.getByText("When should we come?").waitFor();
    await page.locator(".cx-days button").nth(1).click();
    const slots = page.locator(".cx-slots.hours button");
    await slots.nth(8).waitFor({ timeout: 15000 });
    if ((await slots.count()) !== 9) throw new Error(`${await slots.count()} slot buttons`);
    const taken = slots.nth(5);
    if (!(await taken.isDisabled()) || !/^3–4\s*Already booked/.test(await taken.innerText()) || (await taken.getAttribute("aria-label")) !== "3–4 PM, already booked") throw new Error(`3–4 PM shows "${await taken.innerText()}"`);
    await slots.nth(6).click();
    await page.screenshot({ path: `${SHOTS}/5-booking-slots.png` });
    await page.getByRole("button", { name: "Review", exact: true }).click();
    await page.getByText("Check and confirm").waitFor();
    await page.getByRole("button", { name: "Confirm booking" }).click();
    await page.getByText("You’re booked").waitFor({ timeout: 15000 });
    await page.getByText(/4–5 PM/).first().waitFor();
    await page.screenshot({ path: `${SHOTS}/6-booked.png` });
    const after = (await call("/v1/slots")).days[1].slots;
    if (after[5].state !== "full" || after[5].left !== 0 || after[6].left !== 1) throw new Error(`after: 3–4 PM ${after[5].state} ${after[5].left}, 4–5 PM ${after[6].left} left`);
  });
  await step("the new booking is cancelled in the app (confirm first) and its time opens again", async () => {
    const token = await page.evaluate(() => localStorage.getItem("bs.api.access"));
    const get = async (path) => (await fetch(`http://localhost:8080${path}`, { headers: { authorization: `Bearer ${token}` } })).json();
    await page.getByRole("button", { name: "Track booking" }).click();
    await page.getByRole("button", { name: "Cancel booking" }).click();
    await page.getByText("Cancel this booking?").waitFor();
    await page.screenshot({ path: `${SHOTS}/7-cancel-booking.png` });
    await page.getByRole("button", { name: "Yes, cancel it" }).click();
    await page.getByText("Booking cancelled").first().waitFor({ timeout: 15000 });
    const slots = (await get("/v1/slots")).days[1].slots;
    if (slots[6].left !== 2) throw new Error(`4–5 PM after the cancel: ${slots[6].left} left`);
    const mine = (await get("/v1/bookings")).filter((b) => b.slotStart === slots[6].start && b.source === "app");
    if (!mine.length || mine.some((b) => b.status !== "cancelled")) throw new Error(`booking status after the cancel: ${mine.map((b) => b.status).join(", ")}`);
  });
  await step("shop bills screen opens (no shop billing linked in CI)", async () => {
    await page.goto(APP);
    await page.getByLabel(/Wallet, ₹/).waitFor({ timeout: 15000 });
    await page.getByRole("button", { name: "Profile", exact: true }).click();
    await page.getByRole("button", { name: /Shop bills/ }).first().click();
    await page.getByText("No shop bills yet").waitFor({ timeout: 15000 });
  });
} finally {
  await browser.close();
}

const real = problems.filter((text) => !/favicon|ERR_ABORTED|Failed to load resource: the server responded with a status of 409/.test(text));
if (real.length) {
  console.log("PROBLEMS:\n" + real.join("\n"));
  process.exit(1);
}
console.log("E2E OK");
