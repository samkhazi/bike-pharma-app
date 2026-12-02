import { App } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { isNative, store } from "./native";

/**
 * Staff sign-in inside the customer app (Sam, 1 Dec). Customers never see it: the mobile number box takes an email only
 * after it is held down (or when a computer keyboard types a letter), and an email asks for the password instead of a code.
 * The ERP's front door (panel.bikesurgeon.online) checks email + password and gives a one-time ticket; the app then opens
 * the ERP in its own screen (no browser) and opens it straight away on every start, until the person signs out there:
 * the front door then sends the app back to its own login screen (?staff=out).
 * 2 Dec (Sam: closed from the recent apps, the app opened the customer app or "Try again"): the phone can lose the ERP's
 * cookie when the app is closed soon after, so the sign-in also gives the app a key of its own; every start posts it to
 * /__gate/app-resume for a new one-time ticket (a few tries while the internet comes up), so the same login opens again.
 */
export const PANEL = String(import.meta.env.VITE_PANEL_URL || "https://panel.bikesurgeon.online").trim().replace(/\/$/, "");
const KEY = "staff";
const APP_KEY = "staffKey";

export const looksLikeEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

/** Opens the connection to the front door while the password is typed, so the sign-in answers faster. */
export function warmPanel() {
  fetch(`${PANEL}/healthz`, { mode: "no-cors", cache: "no-store" }).catch(() => {});
}

/** Checks email + password at the front door; resolves with the address that signs this screen in (1 minute, once). */
export async function staffSignIn(email: string, password: string) {
  let response: Response;
  try {
    response = await fetch(`${PANEL}/__gate/app-login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ login: email.trim(), password }),
    });
  } catch {
    throw new Error("No internet. Check the connection and try again.");
  }
  const body = (await response.json().catch(() => ({}))) as { open?: string; error?: string; key?: string };
  if (!response.ok || !body.open) throw new Error(body.error || "Could not log in. Try again.");
  store.set(APP_KEY, typeof body.key === "string" ? body.key : "");
  return `${PANEL}${body.open}`;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The app started signed in as staff: its key gives a fresh ticket (the same login), else the ERP as before. */
async function resume() {
  const key = store.get(APP_KEY) || "";
  for (let i = 0; key && i < 4; i++) {
    try {
      const response = await fetch(`${PANEL}/__gate/app-resume`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key }),
        cache: "no-store",
      });
      const body = (await response.json().catch(() => ({}))) as { open?: string };
      if (response.ok && body.open) return openPanel(`${PANEL}${body.open}`);
      // signed out there, or a new password: the ERP's own cookie decides (else the login screen); only a server that
      // did not answer properly (5xx) is asked again
      if (response.status === 401) store.set(APP_KEY, "");
      if (response.status < 500) break;
    } catch {
      // no internet yet (the phone just woke up): try again in a moment; with internet, once more only (an older front
      // door without app-resume answers this way too)
      if (navigator.onLine && i >= 1) break;
    }
    await wait(700 * (i + 1));
  }
  return openPanel();
}

/** Leaves the customer screens for the ERP in this same screen: a white status bar with dark icons, like the ERP. */
export async function openPanel(url = `${PANEL}/`) {
  store.set(KEY, "1");
  store.set("staffPanel", `${PANEL}/`);   // the app's no-internet page (public/offline.html) tries this again
  if (isNative) {
    await Promise.all([
      App.removeAllListeners(),   // the customer screens' back button: the ERP's pages go back on their own
      StatusBar.setOverlaysWebView({ overlay: false }),
      StatusBar.setBackgroundColor({ color: "#FFFFFF" }),
      StatusBar.setStyle({ style: Style.Light }),
      SplashScreen.hide({ fadeOutDuration: 150 }),
    ].map((step) => step.catch(() => {})));
  }
  window.location.replace(url);
}

let back = false;

/** Before the app draws anything: true when the ERP opens instead (a staff member signed in on this phone). */
export function staffStart() {
  const here = new URL(window.location.href);
  if (here.searchParams.has("staff")) {
    // signed out in the ERP (or its sign-in ran out): the app is the customer app again, on its login screen
    store.set(KEY, "");
    store.set(APP_KEY, "");
    back = true;
    here.searchParams.delete("staff");
    window.history.replaceState(null, "", here.pathname + here.search + here.hash);
    return false;
  }
  if (store.get(KEY) !== "1") return false;
  void resume();
  return true;
}

/** The ERP sent this phone back after a sign-out: the app opens on its login screen. */
export const staffCameBack = () => back;
