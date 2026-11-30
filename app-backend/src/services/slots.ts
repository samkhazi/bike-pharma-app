// Online booking slots (Sam 30 Nov 19:25 IST): one-hour slots from the showroom's opening (10 AM) to closing (7 PM),
// 10-11, 11-12, ... 6-7, the same way the Service floor counts them. The app takes only ONLINE_PER_SLOT bookings (2) in a
// slot; the third customer sees it as full and picks the next one. Bookings made at the shop (walk-in, phone, the
// Service floor) have no limit. A slot that has started cannot be booked from the app.
import type pg from "pg";
import type { Config } from "../config.js";
import { many, one, type Queryable } from "../db.js";
import { AppError, badRequest } from "../errors.js";

const HOUR = 3_600_000;

/** The wall-clock parts of an instant in a time zone. */
function wall(at: number, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  return { y: +parts.year, m: +parts.month, d: +parts.day, h: +parts.hour, min: +parts.minute, s: +parts.second };
}

/** The instant of a wall-clock time (y, m, d, h:00) in a time zone. */
export function zoned(y: number, m: number, d: number, h: number, timeZone: string) {
  const guess = Date.UTC(y, m - 1, d, h);
  const w = wall(guess, timeZone);
  const offset = Date.UTC(w.y, w.m - 1, w.d, w.h, w.min, w.s) - guess;
  return guess - offset;
}

export function slotLabelOf(fromHour: number) {
  const h12 = (h: number) => (h % 12) || 12;
  const mer = (h: number) => (h % 24 < 12 ? "AM" : "PM");
  const to = fromHour + 1;
  return mer(fromHour) === mer(to) ? `${h12(fromHour)}–${h12(to)} ${mer(to)}` : `${h12(fromHour)} ${mer(fromHour)}–${h12(to)} ${mer(to)}`;
}

type SlotState = "open" | "full" | "past";
export type SlotDay = { date: string; weekday: string; day: number; slots: { start: string; end: string; label: string; left: number; state: SlotState }[] };

/** The app's booking days (today and the next BOOKING_DAYS - 1) with each slot's places left. */
export async function slotDays(db: Queryable, config: Config, now = Date.now()): Promise<SlotDay[]> {
  const tz = config.TIMEZONE;
  const today = wall(now, tz);
  const days = Array.from({ length: config.BOOKING_DAYS }, (_, i) => {
    const noon = zoned(today.y, today.m, today.d, 12, tz) + i * 24 * HOUR;
    const w = wall(noon, tz);
    return { y: w.y, m: w.m, d: w.d, noon };
  });
  const first = zoned(days[0].y, days[0].m, days[0].d, config.BOOKING_OPEN_HOUR, tz);
  const last = days[days.length - 1];
  const end = zoned(last.y, last.m, last.d, config.BOOKING_CLOSE_HOUR, tz);
  const taken = new Map(
    (await many<{ at: Date; n: number }>(
      db,
      `SELECT slot_start AS at, count(*)::int AS n FROM job_cards
       WHERE source = 'app' AND status <> 'cancelled' AND slot_start >= $1 AND slot_start < $2 GROUP BY slot_start`,
      [new Date(first).toISOString(), new Date(end).toISOString()],
    )).map((r) => [new Date(r.at).getTime(), r.n]),
  );
  return days.map(({ y, m, d, noon }) => ({
    date: `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`,
    weekday: new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short" }).format(new Date(noon)),
    day: d,
    slots: Array.from({ length: config.BOOKING_CLOSE_HOUR - config.BOOKING_OPEN_HOUR }, (_, k) => {
      const hour = config.BOOKING_OPEN_HOUR + k;
      const start = zoned(y, m, d, hour, tz);
      const left = Math.max(0, config.ONLINE_PER_SLOT - (taken.get(start) ?? 0));
      const state: SlotState = start <= now ? "past" : left === 0 ? "full" : "open";
      return { start: new Date(start).toISOString(), end: new Date(start + HOUR).toISOString(), label: slotLabelOf(hour), left, state };
    }),
  }));
}

/**
 * An app booking's slot: one of the hours above, not started, within the booking days, and with a place left. Inside the
 * booking's transaction: a lock on the slot, so two customers cannot both take its last place.
 */
export async function takeSlot(client: pg.PoolClient, config: Config, slotStart: string, slotEnd: string, now = Date.now()) {
  const start = new Date(slotStart).getTime();
  const end = new Date(slotEnd).getTime();
  const tz = config.TIMEZONE;
  const w = wall(start, tz);
  if (Number.isNaN(start) || Number.isNaN(end) || w.min !== 0 || w.s !== 0 || end - start !== HOUR
    || w.h < config.BOOKING_OPEN_HOUR || w.h >= config.BOOKING_CLOSE_HOUR) {
    throw badRequest("invalid_slot", `Pick one of the one-hour slots between ${slotLabelOf(config.BOOKING_OPEN_HOUR).split("–")[0]} and ${slotLabelOf(config.BOOKING_CLOSE_HOUR - 1).split("–")[1]}`);
  }
  if (start <= now) throw badRequest("invalid_slot", "That slot has already started. Pick a later one.");
  const today = wall(now, tz);
  const lastDay = zoned(today.y, today.m, today.d, 0, tz) + config.BOOKING_DAYS * 24 * HOUR;
  if (start >= lastDay) throw badRequest("invalid_slot", `Bookings open ${config.BOOKING_DAYS} days ahead. Pick an earlier day.`);
  const at = new Date(start).toISOString();
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`booking-slot:${at}`]);
  const used = await one<{ n: number }>(
    client, "SELECT count(*)::int AS n FROM job_cards WHERE source = 'app' AND status <> 'cancelled' AND slot_start = $1", [at]);
  if ((used?.n ?? 0) >= config.ONLINE_PER_SLOT) {
    throw new AppError(409, "slot_full", `The ${slotLabelOf(w.h)} slot is already booked. Pick another slot.`);
  }
  return { slotStart: at, slotEnd: new Date(end).toISOString() };
}
