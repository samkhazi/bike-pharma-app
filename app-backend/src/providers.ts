import { findBikePhoto, type BikeQuery, type FoundPhoto, type NoPhoto } from "./bikewale.js";
import type { Config } from "./config.js";
import { AppError, notConfigured } from "./errors.js";

/**
 * Pluggable outbound integrations. Each one is chosen by environment variables, so swapping the SMS gateway,
 * push provider or RC lookup service never touches the routes.
 */
export type Providers = {
  otp: { send(phone: string, code: string, channel: "sms" | "whatsapp"): Promise<void> };
  /** The customer's "booking successful" SMS: the booking number and the hours (a no-op when BOOKING_SMS is off). */
  bookingSms: { send(phone: string, bookingNumber: string, hours: number): Promise<void> };
  /** A WhatsApp message of an approved template through a SmartPing API campaign (a no-op without the key). */
  whatsapp: { send(phone: string, campaign: string, userName: string, params: string[]): Promise<void> };
  push: { send(target: { customerId: string; tokens: { provider: string; token: string }[] }, message: { title: string; body: string; data: Record<string, string> }): Promise<void> };
  /** who: the customer asking (the panel caps how many new numbers one customer can look up in a day). */
  vehicleLookup: { lookup(registrationNumber: string, who?: string): Promise<VehicleLookupResult | null> };
  /** The bike's studio photo from BikeWale, cut out for My Garage (BIKE_PHOTOS). */
  bikePhotos: { find(bike: BikeQuery): Promise<FoundPhoto | NoPhoto> };
};

export type VehicleLookupResult = {
  registrationNumber: string;
  make: string | null;
  model: string | null;
  bodyType: null;
  colourName: string | null;
  makeYear: number | null;
  chassisLast4: string | null;
  /** From the RC: 2 = bike or scooter, 3 = auto, 4 = car, van, bus, truck or tractor; null when the RC does not say. */
  wheels: 2 | 3 | 4 | null;
  /** The RC's vehicle class in its own words (like "Motor Car(LMV)"), when it has one. */
  vehicleClass: string | null;
};

async function postJson(url: string, token: string | undefined, body: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new AppError(502, "upstream_failed", `${new URL(url).host} answered ${response.status}`);
  return response;
}

/**
 * Renflair (renflair.in), the SMS OTP gateway of the old Bike Surgeon app: GET V1.php?API=key&PHONE=10 digits&OTP=code,
 * answered with JSON { status, message }. The key never leaves the server and is never logged.
 */
async function sendRenflair(config: Config, phone: string, code: string, fetcher: typeof fetch) {
  const url = new URL(config.RENFLAIR_URL);
  url.searchParams.set("API", config.RENFLAIR_API_KEY ?? "");
  url.searchParams.set("PHONE", phone.replace(/\D/g, "").slice(-10));
  url.searchParams.set("OTP", code);
  let response: Response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(12_000) });
  } catch (error) {
    console.error(`[otp] the SMS gateway did not answer: ${(error as Error).message}`);
    throw new AppError(502, "sms_failed", "The SMS could not be sent right now. Try again in a minute.");
  }
  const text = await response.text().catch(() => "");
  let status = "";
  let message = "";
  try {
    const data = JSON.parse(text) as { status?: unknown; message?: unknown };
    status = String(data.status ?? "");
    message = String(data.message ?? "");
  } catch {
    message = text;
  }
  // Success is { status: "SUCCESS" }; an answer that says nothing clear counts as sent (the code is saved either way).
  const verdict = status || message;
  if (!response.ok || /fail|error|invalid|insufficient|denied|false|blocked|expired|not\s*sent/i.test(verdict)) {
    const safe = message.split(config.RENFLAIR_API_KEY || "\u0000").join("***").replace(/\s+/g, " ").slice(0, 160);
    console.error(`[otp] the SMS gateway did not send the code (HTTP ${response.status}, ${status || "no status"}): ${safe}`);
    throw new AppError(502, "sms_failed", "The SMS could not be sent right now. Try again in a minute.");
  }
}

/**
 * Renflair's "Service Booking Successful" SMS: GET V7.php?API=key&PHONE=10 digits&OID=booking number&HOUR=hours. The text is
 * Renflair's own approved template; only the two values go in. A refused answer is an error (the worker tries again);
 * the key never shows in an error.
 */
async function sendRenflairBooking(config: Config, phone: string, bookingNumber: string, hours: number, fetcher: typeof fetch) {
  const key = config.RENFLAIR_API_KEY || "\u0000";
  const hide = (text: string) => text.split(key).join("***").replace(/\s+/g, " ").trim().slice(0, 160);
  const url = new URL(config.RENFLAIR_BOOKING_URL);
  url.searchParams.set("API", config.RENFLAIR_API_KEY ?? "");
  url.searchParams.set("PHONE", phone.replace(/\D/g, "").slice(-10));
  url.searchParams.set("OID", bookingNumber);
  url.searchParams.set("HOUR", String(hours));
  let response: Response;
  try {
    response = await fetcher(url, { signal: AbortSignal.timeout(12_000) });
  } catch (error) {
    throw new Error(`the SMS gateway did not answer: ${hide(String((error as Error).message ?? error))}`);
  }
  const text = await response.text().catch(() => "");
  let verdict = text;
  try {
    const data = JSON.parse(text) as { status?: unknown; message?: unknown };
    verdict = `${String(data.status ?? "")} ${String(data.message ?? "")}`;
  } catch {
    // a plain text answer
  }
  if (!response.ok || /fail|error|invalid|insufficient|denied|false|blocked|expired|not\s*sent/i.test(verdict)) {
    throw new Error(`the SMS gateway did not send it (HTTP ${response.status}): ${hide(verdict) || "no answer"}`);
  }
}

/**
 * SmartPing (WhatsApp Business API): POST {apiKey, campaignName, destination, userName, templateParams} to a live API
 * campaign; the campaign holds the approved template. The key never shows in an error.
 */
async function sendSmartping(config: Config, phone: string, campaign: string, userName: string, params: string[], fetcher: typeof fetch) {
  const key = config.SMARTPING_API_KEY || "\u0000";
  const hide = (text: string) => text.split(key).join("***").replace(/\s+/g, " ").trim().slice(0, 200);
  // WhatsApp refuses a value with a line break, a tab or more than 4 spaces in a row, and an empty one
  const clean = (value: string) => value.replace(/[\r\n\t]+/g, " ").replace(/ {2,}/g, " ").trim().slice(0, 200) || "-";
  let response: Response;
  try {
    response = await fetcher(config.SMARTPING_API_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        apiKey: config.SMARTPING_API_KEY,
        campaignName: campaign,
        destination: `+91${phone.replace(/\D/g, "").slice(-10)}`,
        userName: clean(userName),
        source: "bike-surgeon-app",
        templateParams: params.map(clean),
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    throw new Error(`SmartPing did not answer: ${hide(String((error as Error).message ?? error))}`);
  }
  const text = await response.text().catch(() => "");
  let refused = !response.ok;
  try {
    const data = JSON.parse(text) as { success?: unknown; status?: unknown };
    if (data.success === false || data.success === "false" || /^(fail|error)/i.test(String(data.status ?? ""))) refused = true;
  } catch {
    // a plain text answer: the HTTP status decides
  }
  if (refused) throw new Error(`SmartPing did not send it (HTTP ${response.status}): ${hide(text) || "no answer"}`);
}

export function createProviders(config: Config, fetcher: typeof fetch = fetch): Providers {
  const otp: Providers["otp"] =
    config.OTP_PROVIDER === "renflair"
      // Renflair sends SMS only; a WhatsApp request gets the same code by SMS.
      ? { send: (phone, code) => sendRenflair(config, phone, code, fetcher) }
      : config.OTP_PROVIDER === "http"
        ? { send: async (phone, code, channel) => void (await postJson(config.OTP_HTTP_URL!, config.OTP_HTTP_TOKEN, { phone, code, channel, purpose: "login" })) }
        : { send: async (phone, code, channel) => console.info(`[otp] ${channel} code for ${phone}: ${code}`) };

  const push: Providers["push"] =
    config.PUSH_PROVIDER === "onesignal"
      ? {
          async send(target, message) {
            const subscriptions = target.tokens.filter((t) => t.provider === "onesignal").map((t) => t.token);
            if (!subscriptions.length) return;
            const response = await fetch("https://api.onesignal.com/notifications", {
              method: "POST",
              headers: { "content-type": "application/json", authorization: `Key ${config.ONESIGNAL_API_KEY}` },
              body: JSON.stringify({
                app_id: config.ONESIGNAL_APP_ID,
                include_subscription_ids: subscriptions,
                headings: { en: message.title },
                contents: { en: message.body },
                data: message.data,
              }),
              signal: AbortSignal.timeout(10_000),
            });
            if (!response.ok) throw new Error(`OneSignal answered ${response.status}: ${await response.text()}`);
          },
        }
      : { send: async () => {} };

  const vehicleLookup: Providers["vehicleLookup"] = config.VEHICLE_LOOKUP_URL
    ? {
        async lookup(registrationNumber, who) {
          const query = `registration=${encodeURIComponent(registrationNumber)}${who ? `&who=${encodeURIComponent(who)}` : ""}`;
          const response = await fetcher(`${config.VEHICLE_LOOKUP_URL}?${query}`, {
            headers: config.VEHICLE_LOOKUP_TOKEN ? { authorization: `Bearer ${config.VEHICLE_LOOKUP_TOKEN}` } : {},
            signal: AbortSignal.timeout(20_000),
          });
          if (response.status === 404) return null;
          if (response.status === 429) throw new AppError(429, "too_many_lookups", "Too many vehicle numbers today. Enter the details yourself.");
          if (!response.ok) throw new AppError(502, "upstream_failed", `Vehicle lookup answered ${response.status}`);
          const data = (await response.json()) as Partial<VehicleLookupResult>;
          const wheels = Number(data.wheels);
          return {
            registrationNumber,
            make: data.make ?? null,
            model: data.model ?? null,
            bodyType: null,
            colourName: data.colourName ?? null,
            makeYear: data.makeYear ?? null,
            chassisLast4: data.chassisLast4 ?? null,
            wheels: wheels === 2 || wheels === 3 || wheels === 4 ? wheels : null,
            vehicleClass: typeof data.vehicleClass === "string" && data.vehicleClass.trim() ? data.vehicleClass.trim().slice(0, 60) : null,
          };
        },
      }
    : {
        async lookup() {
          throw notConfigured("Vehicle lookup (VEHICLE_LOOKUP_URL)");
        },
      };

  const bookingSms: Providers["bookingSms"] = config.bookingSms
    ? { send: (phone, bookingNumber, hours) => sendRenflairBooking(config, phone, bookingNumber, hours, fetcher) }
    : { send: async () => {} };

  const whatsapp: Providers["whatsapp"] = config.bookingWhatsapp
    ? { send: (phone, campaign, userName, params) => sendSmartping(config, phone, campaign, userName, params, fetcher) }
    : { send: async () => {} };

  const bikePhotos: Providers["bikePhotos"] = {
    find: (bike) =>
      config.BIKE_PHOTOS === "bikewale"
        ? findBikePhoto(bike, { site: config.BIKEWALE_URL, images: config.BIKEWALE_IMAGE_URL, fetcher })
        : Promise.resolve({ none: "bike photos are off", trouble: true }),
  };

  return { otp, push, vehicleLookup, bookingSms, whatsapp, bikePhotos };
}
