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
 */
export const PANEL = String(import.meta.env.VITE_PANEL_URL || "https://panel.bikesurgeon.online").trim().replace(/\/$/, "");
const KEY = "staff";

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
  const body = (await response.json().catch(() => ({}))) as { open?: string; error?: string };
  if (!response.ok || !body.open) throw new Error(body.error || "Could not log in. Try again.");
  return `${PANEL}${body.open}`;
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
    back = true;
    here.searchParams.delete("staff");
    window.history.replaceState(null, "", here.pathname + here.search + here.hash);
    return false;
  }
  if (store.get(KEY) !== "1") return false;
  void openPanel();
  return true;
}

/** The ERP sent this phone back after a sign-out: the app opens on its login screen. */
export const staffCameBack = () => back;
