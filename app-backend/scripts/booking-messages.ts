/**
 * The root word "resend" of the ERP update (bike-surgeon-erp/update.sh) runs this as the app's user (Sam 1 Dec: a customer
 * booked yesterday, before the booking WhatsApp was on: see the booking's time, then send the confirmation on WhatsApp and SMS).
 *
 *   node --env-file=<app .env> dist/scripts/booking-messages.js <10-digit mobile>           the customer's newest bookings,
 *                                                                                          numbered, with their time
 *   node --env-file=<app .env> dist/scripts/booking-messages.js <10-digit mobile> send [N]  the booking confirmation of
 *                                                                                          booking N of that list (without N:
 *                                                                                          the newest one still to come)
 *
 * The app's bookings (job cards) and the bookings of the old app or website (the old booking list a_service_bookings, read
 * only; the ones the app put there are left out). An app booking's SMS and WhatsApp go back in the app's queue (booking_sms,
 * booking_whatsapp 'booked'): the running app sends them within seconds, the same messages as for a new booking, and this waits
 * for its answer. A booking of the old app or website gets the same WhatsApp (its day, and its hour when it has one) and the
 * same SMS (its booking number) straight from here. Nothing else changes. Exit 3: the customer has no booking.
 */
import { loadConfig } from "../src/config.js";
import { createPool, many, type Db } from "../src/db.js";
import { describeError } from "../src/errors.js";
import { createProviders } from "../src/providers.js";
import { bookedParams, slotText } from "../src/worker.js";
import { createOldDb, int, istTime, PHONE10, sqlText, str } from "../src/bridge/old-db.js";

type AppRow = {
  id: string; number: string; status: string; mode: string; slot_start: Date; slot_end: Date; created_at: Date;
  name: string | null; make: string; model: string; registration_number: string; services: string | null;
  sms_sent: Date | null; sms_error: string | null; sms_tries: number | null;
  wa_sent: Date | null; wa_error: string | null; wa_tries: number | null;
};
type Item = {
  label: string; status: string; name: string; when: string; hasHour: boolean; past: boolean; bike: string; services: string;
  pickup: boolean; booked: number; app?: AppRow; web?: { id: number; start: Date | null };
};

const [phoneArg = "", action = "", nArg = ""] = process.argv.slice(2);
const digits = phoneArg.replace(/\D/g, "").slice(-10);
if (!/^[6-9]\d{9}$/.test(digits) || (action !== "" && action !== "send") || !/^\d{0,2}$/.test(nArg)) {
  console.error("Use: booking-messages.js <10-digit mobile> [send [number in the list]]");
  process.exit(2);
}

const config = loadConfig();
const db = createPool(config);
const zone = config.TIMEZONE;
const masked = `******${digits.slice(-4)}`;
const at = (d: Date | number | null) => (d ? new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d)) : "not known");
const dayOf = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short" }).format(d);
const hourOf = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
const state = (sent: Date | null, error: string | null, tries: number | null) =>
  sent && !error ? `sent ${at(sent)}` : sent && error ? `not sent (${error})` : error ? `not sent yet (${tries ?? 0} tries: ${error})` : tries === null ? "not sent" : "in the queue";

async function appBookings(pool: Db) {
  return many<AppRow>(
    pool,
    `SELECT jc.id, jc.number, jc.status, jc.mode, jc.slot_start, jc.slot_end, jc.created_at, c.name, v.make, v.model, v.registration_number,
            (SELECT string_agg(s.name, ', ' ORDER BY s.name) FROM job_card_services s WHERE s.job_card_id = jc.id) AS services,
            bs.sent_at AS sms_sent, bs.last_error AS sms_error, bs.attempts AS sms_tries,
            bw.sent_at AS wa_sent, bw.last_error AS wa_error, bw.attempts AS wa_tries
     FROM job_cards jc JOIN customers c ON c.id = jc.customer_id JOIN vehicles v ON v.id = jc.vehicle_id
     LEFT JOIN booking_sms bs ON bs.job_card_id = jc.id
     LEFT JOIN booking_whatsapp bw ON bw.job_card_id = jc.id AND bw.kind = 'booked'
     WHERE jc.source = 'app' AND right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 10) = $1
     ORDER BY jc.created_at DESC LIMIT 5`,
    [digits],
  );
}

const appItem = (b: AppRow): Item => ({
  label: `App booking ${b.number}`, status: b.status, name: (b.name ?? "").trim(), hasHour: true,
  when: slotText(new Date(b.slot_start), new Date(b.slot_end), zone), past: new Date(b.slot_end).getTime() < Date.now(),
  bike: [b.make, b.model, b.registration_number].map((part) => (part ?? "").trim()).filter(Boolean).join(" "),
  services: b.services || "Service", pickup: b.mode === "pickup", booked: new Date(b.created_at).getTime(), app: b,
});

/** The customer's bookings in the old booking list, without the ones the app put there. */
async function webBookings(): Promise<Item[]> {
  if (!config.OLD_DB_USER) return [];
  const old = createOldDb({
    host: config.OLD_DB_HOST, port: config.OLD_DB_PORT, user: config.OLD_DB_USER, password: config.OLD_DB_PASS ?? "",
    database: config.OLD_DB_BS, publicKey: config.OLD_DB_PUBKEY === "1", bin: config.MYSQL_BIN,
  });
  const fromApp = new Set((await many<{ id: number }>(
    db,
    `SELECT b.old_booking_id AS id FROM bridge_booking_requests b JOIN job_cards jc ON jc.id = b.job_card_id JOIN customers c ON c.id = jc.customer_id
     WHERE b.old_booking_id IS NOT NULL AND right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 10) = $1`,
    [digits],
  ).catch(() => [])).map((row) => Number(row.id)));
  const rows = await old.select(
    "a_service_bookings",
    { id: "id", n: "name", t: "type", pk: "pickupType", bike: "bike_details", note: "note", at: "date_time", day: "scheduled_for", st: "status" },
    `${PHONE10("phone")} = ${sqlText(digits)} ORDER BY id DESC LIMIT 8`,
  );
  return rows.filter((row) => !fromApp.has(int(row.id)) && !/New app /.test(str(row.note, 300))).map((row) => {
    const id = int(row.id);
    const dayText = str(row.day, 40);
    const iso = istTime(dayText);
    const hasHour = /\d{1,2}:\d{2}/.test(dayText);
    const start = iso ? new Date(iso) : null;
    const end = start ? start.getTime() + (hasHour ? 3_600_000 : 86_400_000) : null;
    return {
      label: `Booking #${id} (old app or website)`, status: str(row.st, 20).toLowerCase() || "pending", name: str(row.n, 80),
      when: start ? (hasHour ? `${dayOf(start)}, ${hourOf(start)}` : dayOf(start)) : "", hasHour, past: end !== null && end < Date.now(),
      bike: str(row.bike, 120), services: str(row.t, 120) || "Service", pickup: /^(home|work|office|pick)/i.test(str(row.pk, 20)),
      booked: Date.parse(istTime(row.at) ?? "") || 0,
      // a booking with only a day: the hours for the SMS count from 10 AM, when the workshop opens
      web: { id, start: start && !hasHour ? new Date(start.getTime() + 10 * 3_600_000) : start },
    };
  });
}

const cancelled = (item: Item) => /cancel|reject/.test(item.status);

try {
  const apps = (await appBookings(db)).map(appItem);
  let webs: Item[] = [];
  try {
    webs = await webBookings();
  } catch (error) {
    console.log(`WARN    the old app's and website's bookings could not be read (${describeError(error)}): only the app's are shown`);
  }
  const list = [...apps, ...webs].sort((a, b) => b.booked - a.booked).slice(0, 8);
  if (list.length === 0) {
    console.log(`The customer ${masked} has no booking (app, old app or website).`);
    process.exitCode = 3;
  } else if (action === "") {
    console.log(`Bookings of the customer ${masked}, newest first:`);
    list.forEach((item, i) => {
      console.log("");
      console.log(`  [${i + 1}] ${item.label} · ${item.status}${item.name ? ` · ${item.name}` : ""}`);
      console.log(`      ${item.hasHour ? "Time:" : "Day: "}      ${item.when || "not given"}${item.past ? " (this time has passed)" : ""}`);
      console.log(`      Bike:      ${item.bike || "not given"}`);
      console.log(`      Work:      ${item.services} · ${item.pickup ? "pickup from home" : "brings the bike"}`);
      console.log(`      Booked:    ${at(item.booked || null)}`);
      if (item.app) {
        console.log(`      SMS:       ${state(item.app.sms_sent, item.app.sms_error, item.app.sms_tries)}`);
        console.log(`      WhatsApp:  ${state(item.app.wa_sent, item.app.wa_error, item.app.wa_tries)}`);
      }
    });
    if (!config.bookingSms) console.log("\nNOTE    the booking SMS is off in the app's settings: only the WhatsApp can go");
    if (!config.bookingWhatsapp) console.log("\nNOTE    the booking WhatsApp is off in the app's settings (run: bash /root/bs-erp-update.sh whatsapp): only the SMS can go");
  } else {
    const pick = nArg ? list[Number(nArg) - 1] : list.find((item) => !cancelled(item) && !item.past && item.when);
    if (!pick) throw new Error(nArg ? `there is no booking ${nArg} in the list` : "the customer has no booking that is still to come");
    if (cancelled(pick)) throw new Error(`${pick.label} is ${pick.status}: no confirmation for it`);
    if (!pick.when) throw new Error(`${pick.label} has no day: no confirmation for it`);
    if (pick.past) throw new Error(`the time of ${pick.label} has passed (${pick.when}): no confirmation for it`);
    if (!config.bookingSms && !config.bookingWhatsapp) throw new Error("both the booking SMS and the booking WhatsApp are off in the app's settings");
    console.log(`== The booking confirmation of ${pick.label} (${pick.when}) to ${masked}`);
    let bad = 0;
    const report = (what: string, sent: boolean, error: string | null) => {
      if (sent) console.log(`OK      ${what} sent to ${masked}`);
      else { bad += 1; console.log(`FAILED  ${what}: ${error ?? "the app did not send it within a minute (is the app running?)"}`); }
    };
    if (pick.app) {
      const id = pick.app.id;
      if (config.bookingSms) {
        await db.query(
          `INSERT INTO booking_sms (job_card_id) VALUES ($1)
           ON CONFLICT (job_card_id) DO UPDATE SET sent_at = NULL, attempts = 0, last_error = NULL, next_attempt_at = now()`,
          [id],
        );
      }
      if (config.bookingWhatsapp) {
        await db.query(
          `INSERT INTO booking_whatsapp (job_card_id, kind) VALUES ($1, 'booked')
           ON CONFLICT (job_card_id, kind) DO UPDATE SET sent_at = NULL, attempts = 0, last_error = NULL, next_attempt_at = now()`,
          [id],
        );
      }
      // the running app's worker sends them (every few seconds): its answer
      let now: AppRow | undefined;
      const settled = (sent: Date | null, error: string | null) => sent !== null || error !== null;
      for (let i = 0; i < 30; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        now = (await appBookings(db)).find((b) => b.id === id);
        if (now && (!config.bookingSms || settled(now.sms_sent, now.sms_error)) && (!config.bookingWhatsapp || settled(now.wa_sent, now.wa_error))) break;
      }
      if (config.bookingSms) report("booking SMS", Boolean(now?.sms_sent && !now.sms_error), now?.sms_error ?? null);
      if (config.bookingWhatsapp) report("booking WhatsApp", Boolean(now?.wa_sent && !now.wa_error), now?.wa_error ?? null);
    } else {
      const providers = createProviders(config);
      const name = pick.name || "Customer";
      if (config.bookingSms) {
        const start = pick.web?.start?.getTime() ?? Date.now();
        const hours = config.BOOKING_SMS_HOURS === "slot" ? Math.max(1, Math.ceil((start - Date.now()) / 3_600_000)) : Number(config.BOOKING_SMS_HOURS);
        try {
          await providers.bookingSms.send(digits, String(pick.web?.id), hours);
          report("booking SMS", true, null);
        } catch (error) {
          report("booking SMS", false, describeError(error));
        }
      }
      if (config.bookingWhatsapp) {
        try {
          await providers.whatsapp.send(digits, config.WA_CAMPAIGN_BOOKED, name, bookedParams(name, pick.when, pick.bike || "-", pick.services, pick.pickup));
          report("booking WhatsApp", true, null);
        } catch (error) {
          report("booking WhatsApp", false, describeError(error));
        }
      }
    }
    if (bad) process.exitCode = 1;
  }
} catch (error) {
  console.error(`FAILED  ${describeError(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
