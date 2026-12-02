// End-to-end check of the hidden staff sign-in (run in CI; src/staff.ts, Sam 1 Dec): the number box held down takes an
// email, an email asks for the password (no code), the ERP's front door opens in the same screen, the next start opens the
// ERP straight away, and signing out there comes back to the app's login screen. Starts the real front door
// (bike-surgeon-erp/front-door) on :3022 with one stand-in panel. Needs the app built with VITE_PANEL_URL on :5173.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import http from "node:http";
import path from "node:path";

const APP = process.env.APP_URL ?? "http://localhost:5173";
const PANEL = process.env.PANEL_URL ?? "http://127.0.0.1:3022";
const EMAIL = "owner@shop.test";
const PASSWORD = "owner-pass-1";
const SHOTS = process.env.SHOTS ?? "../e2e-shots";
mkdirSync(SHOTS, { recursive: true });

// a stand-in panel behind the front door: its sign-in with phone + PIN, and one page
const sessions = new Set();
const fake = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    if (req.method === "POST" && req.url === "/api/login") {
      const token = `t${Math.random().toString(36).slice(2)}`;
      sessions.add(token);
      res.writeHead(200, { "content-type": "application/json", "set-cookie": `bs_admin=${token}; Path=/; HttpOnly` });
      return res.end('{"ok":true}');
    }
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "content-type": "text/html" });
      return res.end('<!doctype html><html><body style="font:16px system-ui;padding:24px"><h1>Stand-in panel</h1><p id="panel-ok">Signed in</p></body></html>');
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end("{}");
  });
});
await new Promise((resolve) => fake.listen(0, "127.0.0.1", resolve));
const fakePort = String(fake.address().port);

const port = new URL(PANEL).port || "80";
const gate = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.resolve("../bike-surgeon-erp/front-door/server/index.js")], {
  env: {
    ...process.env,
    PORT: port,
    DB_FILE: path.join(mkdtempSync(path.join(tmpdir(), "gate-")), "front.db"),
    GATE_KEY: "e2e-key",
    GATE_OWNER_EMAIL: EMAIL,
    GATE_OWNER_PASSWORD: PASSWORD,
    START_PIN: "1234",
    PORT_ADMIN: fakePort,
    PORT_CASHIER: fakePort,
    PORT_INVENTORY: fakePort,
    APP_ORIGINS: new URL(APP).origin,
  },
  stdio: ["ignore", "inherit", "inherit"],
});
for (let i = 0; i < 40; i++) {
  if (await fetch(`${PANEL}/healthz`).then((r) => r.ok, () => false)) break;
  await new Promise((resolve) => setTimeout(resolve, 250));
}

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const problems = [];
page.on("pageerror", (error) => problems.push(`page error: ${error.message} (${page.url()})`));
page.on("console", (message) => {
  // a refused password is a 401 answer, which the browser itself logs as a failed load
  if (message.type() === "error" && page.url().startsWith(APP) && !message.text().startsWith("Failed to load resource")) problems.push(`console: ${message.text()}`);
});

const step = async (name, fn) => {
  try {
    await fn();
    console.log(`PASS ${name}`);
  } catch (error) {
    await page.screenshot({ path: `${SHOTS}/failed-staff-${name.replace(/\W+/g, "-")}.png` }).catch(() => {});
    console.log(`FAIL ${name}: ${error.message}`);
    problems.push(`step failed: ${name}`);
    throw error;
  }
};
const holdDown = async (locator, ms) => {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
};

let code = 0;
try {
  await step("the login screen asks only for the mobile number", async () => {
    await page.goto(APP);
    await page.getByLabel("Skip intro").click();
    await page.getByText("Mobile number", { exact: true }).waitFor();
    if (await page.getByText(/email|password|staff/i).count()) throw new Error("the login screen shows staff words");
    // a short tap is the normal number box with the app's keypad
    const tel = page.locator('input[type="tel"]');
    await tel.click();
    await page.getByRole("button", { name: "5", exact: true }).waitFor();
    // the empty key left of 0 shows nothing, and a short tap on it (or on the box) does nothing
    const blank = page.locator(".cx-key-blank");
    if ((await blank.textContent()) !== "" || (await blank.getAttribute("role")) !== null) throw new Error("the empty key shows something");
    await blank.click();
    await tel.click();
    if ((await page.locator('input[type="email"]').count()) !== 0) throw new Error("a tap opened the email box");
    await page.screenshot({ path: `${SHOTS}/staff-1-login.png` });
  });
  await step("held down, the empty key left of 0 opens the email box with the phone's keyboard", async () => {
    await holdDown(page.locator(".cx-key-blank"), 900);
    const mail = page.locator('input[type="email"]');
    await mail.waitFor();
    await page.getByText("Mobile number or email", { exact: true }).waitFor();
    if (await page.getByRole("button", { name: "5", exact: true }).count()) throw new Error("the app's keypad is still there");
    if (!(await mail.evaluate((el) => el === document.activeElement))) throw new Error("the email box is not ready to type");
    await page.keyboard.type(EMAIL);
    if ((await mail.inputValue()) !== EMAIL) throw new Error(`the email box shows "${await mail.inputValue()}"`);
    await page.screenshot({ path: `${SHOTS}/staff-2-email.png` });
  });
  await step("an email asks for the password; a wrong one is refused with the ERP's message", async () => {
    await page.getByRole("button", { name: "Continue" }).click();
    const pass = page.getByLabel("Password", { exact: true });
    await pass.waitFor();
    if (await page.getByText("Enter the code").count()) throw new Error("a code screen opened");
    await page.getByText(EMAIL).waitFor();
    await pass.fill("wrong-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByText("Wrong mobile number, email or password.").waitFor({ timeout: 10000 });
    if (!page.url().startsWith(APP)) throw new Error("left the app with a wrong password");
    await page.getByRole("button", { name: "Show password" }).click();
    if ((await pass.getAttribute("type")) !== "text") throw new Error("the eye does not show the password");
    await page.screenshot({ path: `${SHOTS}/staff-3-password.png` });
  });
  await step("the right password opens the ERP in the same screen", async () => {
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await page.waitForURL(`${PANEL}/`, { timeout: 15000 });
    await page.locator("#frames iframe").first().waitFor({ state: "attached", timeout: 15000 });
    const me = await page.evaluate(() => fetch("/__gate/me").then((r) => r.json()));
    if (me.email !== EMAIL) throw new Error(`signed in as ${JSON.stringify(me)}`);
    await page.frameLocator("#frames iframe").first().locator("#panel-ok").waitFor({ timeout: 15000 });
    await page.screenshot({ path: `${SHOTS}/staff-4-erp.png` });
  });
  await step("the next start opens the ERP straight away", async () => {
    const at = Date.now();
    await page.goto(APP);
    await page.waitForURL(`${PANEL}/`, { timeout: 10000 });
    await page.locator("#frames").waitFor();
    console.log(`     the ERP opened ${Date.now() - at} ms after the app started`);
  });
  await step("the phone lost the ERP's cookie (app closed from the recent apps): the next start still opens the same login", async () => {
    await page.context().clearCookies();
    await page.goto(APP);
    await page.waitForURL(`${PANEL}/`, { timeout: 15000 });
    await page.locator("#frames").waitFor();
    const me = await page.evaluate(() => fetch("/__gate/me").then((r) => r.json()));
    if (me.email !== EMAIL) throw new Error(`after the lost cookie: ${JSON.stringify(me)}`);
  });
  await step("signing out in the ERP comes back to the app's login screen", async () => {
    await page.locator("#burger").click();
    await page.locator("#mebtn").click();
    await page.locator("#out").click();
    await page.waitForURL((url) => url.href.startsWith(APP), { timeout: 15000 });
    await page.locator('input[type="tel"]').waitFor();
    if (page.url().includes("staff=")) throw new Error(`the address still has the staff word: ${page.url()}`);
    if ((await page.evaluate(() => localStorage.getItem("bs.staff"))) !== "") throw new Error("the app still opens the ERP");
    if (await page.evaluate(() => localStorage.getItem("bs.staffKey"))) throw new Error("the app still keeps its key");
    await page.screenshot({ path: `${SHOTS}/staff-5-signed-out.png` });
    await page.goto(APP);
    await page.waitForTimeout(1500);
    if (!page.url().startsWith(APP)) throw new Error(`the app went to ${page.url()} after signing out`);
  });
  await step("held down, the number box itself opens the email box too; a number there still gets the code", async () => {
    await page.getByLabel("Skip intro").click().catch(() => {});
    const tel = page.locator('input[type="tel"]');
    await tel.click();
    await holdDown(tel, 900);
    const mail = page.locator('input[type="email"]');
    await mail.waitFor();
    if (!(await mail.evaluate((el) => el === document.activeElement))) throw new Error("the email box is not ready to type");
    await page.keyboard.type("98765 43210");
    if (await page.getByRole("button", { name: "Continue" }).isDisabled()) throw new Error("a mobile number in the email box is refused");
    await mail.fill("someone@");
    if (!(await page.getByRole("button", { name: "Continue" }).isDisabled())) throw new Error("a half email is taken");
  });
  await step("a computer keyboard: a letter in the number box switches to the email box and keeps typing", async () => {
    await page.goto(APP);
    await page.getByLabel("Skip intro").click();
    const tel = page.locator('input[type="tel"]');
    await tel.click();
    await tel.press("s");
    const mail = page.locator('input[type="email"]');
    await mail.waitFor();
    await page.keyboard.type("am@shop.test");
    if ((await mail.inputValue()) !== "sam@shop.test") throw new Error(`the email box shows "${await mail.inputValue()}"`);
  });
  if (problems.length) throw new Error(problems.join("\n"));
  console.log("Staff sign-in: all steps passed");
} catch (error) {
  console.log(problems.join("\n"));
  console.log(error.message);
  code = 1;
} finally {
  await browser.close();
  gate.kill();
  fake.close();
}
process.exit(code);
