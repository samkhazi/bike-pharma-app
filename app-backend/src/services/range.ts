// The online booking range (Sam 4 Dec 2026, Flow 1): the app books a pickup or a visit only within the range of the showroom
// (its pin and the km: ERP > Admin > Settings > Workflow, default 40 km). The app asks for the location before it books and
// shows the out of area screen; the server checks again on save, with the range as it is in the ERP at that moment (Sam 6 Dec:
// a km changed in the ERP counts for the very next booking). A booking without a location (the older app) is not stopped.
// When the admin panel does not answer, the last range it gave is used (or none).
import type { Config } from "../config.js";
import { AppError } from "../errors.js";

export const OUT_OF_AREA = "Out of service area. Online booking is not available at your location. Please visit or call Bike Surgeon.";
export type BookingRange = { km: number; latitude: number; longitude: number };
type Point = { latitude: number; longitude: number };

let cache: { at: number; url: string; value: BookingRange | null } | null = null;
const FRESH_MS = 60_000;

/** The range set in the ERP, or null (not set, switched off, or never read). `fresh` asks the ERP now (the booking's check);
 *  otherwise a range read in the last minute is used (the app's workshop details). */
export async function bookingRange(config: Config, fetcher: typeof fetch = fetch, fresh = false): Promise<BookingRange | null> {
  if (config.BOOKING_RANGE === "off") return null;
  const url = `${config.ERP_ADMIN_URL.replace(/\/+$/, "")}/api/pub/range`;
  if (!fresh && cache && cache.url === url && Date.now() - cache.at < FRESH_MS) return cache.value;
  let value: BookingRange | null = cache && cache.url === url ? cache.value : null;
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(3000), headers: { accept: "application/json" } });
    if (res.ok) {
      const j = (await res.json()) as { on?: unknown; lat?: unknown; lng?: unknown; km?: unknown };
      const latitude = Number(j.lat), longitude = Number(j.lng), km = Number(j.km);
      value = j.on && j.lat != null && j.lng != null && Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90
        && Math.abs(longitude) <= 180 && Number.isFinite(km) && km > 0 ? { km, latitude, longitude } : null;
    }
  } catch { /* the admin panel did not answer: keep the last range */ }
  cache = { at: Date.now(), url, value };
  return value;
}

/** Straight-line distance in km (haversine). */
export function distanceKm(a: Point, b: Point) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude), dLng = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const okPoint = (p: { latitude?: number | null; longitude?: number | null } | null | undefined): p is Point =>
  !!p && typeof p.latitude === "number" && typeof p.longitude === "number" && Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
  && (p.latitude !== 0 || p.longitude !== 0);

/** Throws out_of_area (422) when the point is farther than the range from the showroom. */
export async function checkRange(config: Config, point: { latitude?: number | null; longitude?: number | null } | null, fetcher: typeof fetch = fetch) {
  if (!okPoint(point)) return;
  const range = await bookingRange(config, fetcher, true);
  if (!range) return;
  if (distanceKm(range, point) > range.km) throw new AppError(422, "out_of_area", OUT_OF_AREA);
}

/** For the tests: forget the cached range. */
export function resetRangeCache() { cache = null; }
