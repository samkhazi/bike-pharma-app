import type { Config } from "../config.js";
import { AppError } from "../errors.js";

/**
 * Place names for the address map: the name of the spot under the pin, and the search box.
 * OpenStreetMap's Nominatim is asked by this server (never by the phones), politely: one request a second, a clear
 * User-Agent, and answers kept for a day, so moving the pin back and forth costs nothing.
 */

export type PlaceName = { area: string; line: string; city: string; postcode: string };
export type Place = { name: string; line: string; latitude: number; longitude: number };

type Address = Record<string, string | undefined>;

const DAY = 24 * 3600_000;
const cache = new Map<string, { at: number; value: unknown }>();
let queue: Promise<unknown> = Promise.resolve();
let lastCall = 0;

function remember(key: string, value: unknown) {
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 3000) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  return value;
}

function recall<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > DAY) {
    cache.delete(key);
    return undefined;
  }
  return hit.value as T;
}

/** One request a second to the geocoder, in the order they came. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastCall + 1100 - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastCall = Date.now();
    return work();
  });
  queue = run.catch(() => undefined);
  return run;
}

async function ask(config: Config, path: string, params: Record<string, string>, fetcher: typeof fetch) {
  const url = new URL(path, config.GEOCODER_URL.endsWith("/") ? config.GEOCODER_URL : `${config.GEOCODER_URL}/`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return inTurn(async () => {
    let response: Response;
    try {
      response = await fetcher(url, {
        headers: { "user-agent": `BikeSurgeonApp/1.0 (+${config.PUBLIC_BASE_URL})`, "accept-language": "en" },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new AppError(502, "places_unavailable", "Place names are not available right now. Type the address below.");
    }
    if (!response.ok) throw new AppError(502, "places_unavailable", "Place names are not available right now. Type the address below.");
    return (await response.json()) as unknown;
  });
}

const clean = (value: string | undefined) => String(value ?? "").replace(/\s+/g, " ").trim();

function lineOf(address: Address, extra: string[] = []) {
  const street = [clean(address.house_number), clean(address.road)].filter(Boolean).join(" ");
  const parts = [...extra, street, clean(address.neighbourhood), clean(address.suburb ?? address.quarter), clean(address.city_district),
    clean(address.city ?? address.town ?? address.village), clean(address.postcode)];
  const seen = new Set<string>();
  return parts.filter((part) => {
    const key = part.toLowerCase();
    if (!part || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(", ");
}

export async function placeName(config: Config, latitude: number, longitude: number, fetcher: typeof fetch = fetch): Promise<PlaceName> {
  if (config.GEOCODER === "off") return { area: "Pinned location", line: "", city: "", postcode: "" };
  const key = `r:${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  const known = recall<PlaceName>(key);
  if (known) return known;
  const data = (await ask(config, "reverse", {
    format: "jsonv2", lat: latitude.toFixed(6), lon: longitude.toFixed(6), zoom: "18", addressdetails: "1",
  }, fetcher)) as { address?: Address; name?: string; error?: string } | null;
  const address = data?.address ?? {};
  const city = clean(address.city ?? address.town ?? address.village ?? address.county);
  const area = clean(address.neighbourhood ?? address.suburb ?? address.quarter ?? address.city_district ?? address.road ?? address.hamlet) || city || "Pinned location";
  const name = clean(data?.name);
  const value: PlaceName = { area, line: lineOf(address, name && name !== area ? [name] : []), city, postcode: clean(address.postcode) };
  return remember(key, value) as PlaceName;
}

export async function searchPlaces(config: Config, query: string, near: { latitude: number; longitude: number } | null, fetcher: typeof fetch = fetch): Promise<Place[]> {
  const q = query.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!q || config.GEOCODER === "off") return [];
  const key = `s:${q.toLowerCase()}:${near ? `${near.latitude.toFixed(1)},${near.longitude.toFixed(1)}` : ""}`;
  const known = recall<Place[]>(key);
  if (known) return known;
  const params: Record<string, string> = { format: "jsonv2", q, countrycodes: "in", limit: "6", addressdetails: "1" };
  if (near) {
    const box = 0.6;
    params.viewbox = [near.longitude - box, near.latitude + box, near.longitude + box, near.latitude - box].map((n) => n.toFixed(4)).join(",");
  }
  const data = (await ask(config, "search", params, fetcher)) as { lat?: string; lon?: string; name?: string; display_name?: string; address?: Address }[] | null;
  const places = (Array.isArray(data) ? data : []).map((item) => {
    const latitude = Number(item.lat);
    const longitude = Number(item.lon);
    const display = clean(item.display_name);
    const name = clean(item.name) || display.split(",")[0] || q;
    return { name, line: lineOf(item.address ?? {}, []) || display, latitude, longitude };
  }).filter((place) => Number.isFinite(place.latitude) && Number.isFinite(place.longitude));
  return remember(key, places) as Place[];
}
