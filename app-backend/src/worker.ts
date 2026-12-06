import { createHmac } from "node:crypto";
import type { Config } from "./config.js";
import { many, one, tx, type Db } from "./db.js";
import type { Providers } from "./providers.js";
import { slotLabelOf } from "./services/slots.js";

const BATCH = 25;
const MAX_BACKOFF_SECONDS = 3600;

/** HMAC-SHA256 over "<timestamp>.<raw body>", sent as X-BikeSurgeon-Signature: t=<timestamp>,v1=<hex>. */
export function signWebhook(secret: string, body: string, timestamp = Math.floor(Date.now() / 1000)) {
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${signature}`;
}

export async function deliverWebhooks(db: Db, config: Config) {
  if (!config.WEBHOOK_URL || !config.WEBHOOK_SECRET) return 0;
  return tx(db, async (client) => {
    // One deliverer at a time, so several API instances cannot send events out of order.
    const lock = await one<{ locked: boolean }>(client, "SELECT pg_try_advisory_xact_lock(727001) AS locked");
    if (!lock?.locked) return 0;
    // The oldest undelivered event goes first. While it is waiting out a retry delay, nothing behind it is sent.
    const events = await many<{ id: number; event_type: string; entity_type: string; entity_id: string; payload: unknown; created_at: string; attempts: number; due: boolean }>(
      client,
      `SELECT id, event_type, entity_type, entity_id, payload, created_at, attempts, next_attempt_at <= now() AS due FROM integration_events
       WHERE delivered_at IS NULL ORDER BY id LIMIT $1`,
      [BATCH],
    );
    if (!events[0]?.due) return 0;
    let delivered = 0;
    for (const event of events) {
      const body = JSON.stringify({ id: event.id, type: event.event_type, entityType: event.entity_type, entityId: event.entity_id, createdAt: event.created_at, payload: event.payload });
      try {
        const response = await fetch(config.WEBHOOK_URL!, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-bikesurgeon-event": event.event_type,
            "x-bikesurgeon-delivery": String(event.id),
            "x-bikesurgeon-signature": signWebhook(config.WEBHOOK_SECRET!, body),
          },
          body,
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await client.query("UPDATE integration_events SET delivered_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1", [event.id]);
        delivered += 1;
      } catch (error) {
        const backoff = Math.min(MAX_BACKOFF_SECONDS, 10 * 2 ** event.attempts);
        await client.query(
          "UPDATE integration_events SET attempts = attempts + 1, last_error = $2, next_attempt_at = now() + make_interval(secs => $3) WHERE id = $1",
          [event.id, String((error as Error).message ?? error).slice(0, 500), backoff],
        );
        // Keep delivery in order: stop at the first failure and retry from here next time.
        break;
      }
    }
    return delivered;
  });
}

async function deliverPush(db: Db, config: Config, providers: Providers) {
  if (config.PUSH_PROVIDER === "none") return 0;
  const pending = await many<{ id: string; customer_id: string; title: string; body: string; target_screen: string | null; job_card_id: string | null }>(
    db,
    `SELECT id, customer_id, title, body, target_screen, job_card_id FROM notifications
     WHERE pushed_at IS NULL AND created_at > now() - interval '1 day' ORDER BY created_at LIMIT $1`,
    [BATCH],
  );
  for (const notice of pending) {
    const tokens = await many<{ provider: string; token: string }>(db, "SELECT provider, token FROM device_tokens WHERE customer_id = $1", [notice.customer_id]);
    try {
      await providers.push.send(
        { customerId: notice.customer_id, tokens },
        { title: notice.title, body: notice.body, data: { notificationId: notice.id, screen: notice.target_screen ?? "", jobCardId: notice.job_card_id ?? "" } },
      );
      await db.query("UPDATE notifications SET pushed_at = now() WHERE id = $1", [notice.id]);
    } catch (error) {
      console.error(`[push] ${notice.id}: ${(error as Error).message}`);
    }
  }
  return pending.length;
}

/**
 * The customer's "booking successful" SMS (BOOKING_SMS, Renflair V7) for each new app booking, once. Bookings made in the
 * last 30 minutes are queued (switching it on never texts older ones); up to 5 tries; a booking cancelled before its SMS
 * went gets none. The number in it is the one the workshop's pages show (Booking #<its id in the old booking list>) once
 * the bridge has written the booking there (with OLD_DB_WRITE on it waits up to 90 s for that), else the app's own
 * (BS-2026-000124 -> 124).
 */
export async function deliverBookingSms(db: Db, config: Config, providers: Providers) {
  if (!config.bookingSms) return 0;
  const waitForOld = config.BRIDGE === "on" && config.OLD_DB_WRITE === "on";
  return tx(db, async (client) => {
    const lock = await one<{ locked: boolean }>(client, "SELECT pg_try_advisory_xact_lock(727003) AS locked");
    if (!lock?.locked) return 0;
    await client.query(
      `INSERT INTO booking_sms (job_card_id)
       SELECT id FROM job_cards WHERE source = 'app' AND created_at > now() - interval '30 minutes'
         AND customer_id NOT IN (SELECT id FROM customers WHERE phone = $1)
       ON CONFLICT DO NOTHING`,
      [config.reviewPhone],
    );
    const due = await many<{ job_card_id: string; attempts: number; number: string; status: string; slot_start: string; phone: string; old_booking_id: number | null; young: boolean }>(
      client,
      `SELECT s.job_card_id, s.attempts, jc.number, jc.status, jc.slot_start, c.phone, b.old_booking_id,
              jc.created_at > now() - interval '90 seconds' AS young
       FROM booking_sms s JOIN job_cards jc ON jc.id = s.job_card_id JOIN customers c ON c.id = jc.customer_id
       LEFT JOIN bridge_booking_requests b ON b.job_card_id = jc.id
       WHERE s.sent_at IS NULL AND s.attempts < 5 AND s.next_attempt_at <= now()
       ORDER BY s.created_at LIMIT 10`,
    );
    let sent = 0;
    for (const row of due) {
      if (row.status === "cancelled") {
        await client.query("UPDATE booking_sms SET sent_at = now(), last_error = 'cancelled before its SMS' WHERE job_card_id = $1", [row.job_card_id]);
        continue;
      }
      if (waitForOld && !row.old_booking_id && row.young) continue;   // the workshop's booking number comes in a moment
      const number = row.old_booking_id ? String(row.old_booking_id) : String(Number(row.number.replace(/\D/g, "").slice(-6)) || row.number);
      const hours = config.BOOKING_SMS_HOURS === "slot"
        ? Math.max(1, Math.ceil((new Date(row.slot_start).getTime() - Date.now()) / 3_600_000))
        : Number(config.BOOKING_SMS_HOURS);
      try {
        await providers.bookingSms.send(row.phone, number, hours);
        await client.query(
          "UPDATE booking_sms SET sent_at = now(), booking_number = $2, attempts = attempts + 1, last_error = NULL WHERE job_card_id = $1",
          [row.job_card_id, number],
        );
        sent += 1;
      } catch (error) {
        const message = String((error as Error).message ?? error).slice(0, 300);
        console.error(`[booking-sms] ${row.number}: ${message}`);
        await client.query(
          "UPDATE booking_sms SET attempts = attempts + 1, last_error = $2, next_attempt_at = now() + make_interval(secs => $3) WHERE job_card_id = $1",
          [row.job_card_id, message, Math.min(1800, 30 * 2 ** row.attempts)],
        );
      }
    }
    return sent;
  });
}

/** A booking's day and time for a message: "Wed 2 Dec, 3–4 PM" (the workshop's time zone). */
export function slotText(start: Date, end: Date, timeZone: string) {
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(start);
  const parts = (at: Date) => Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" })
    .formatToParts(at).map((p) => [p.type, Number(p.value)]));
  const from = parts(start);
  if (from.minute === 0 && end.getTime() - start.getTime() === 3_600_000) return `${day}, ${slotLabelOf(from.hour)}`;
  const time = (at: Date) => new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit", hour12: true }).format(at);
  return `${day}, ${time(start)}–${time(end)}`;
}

/** The 5 values of the booked WhatsApp (WA_CAMPAIGN_BOOKED): name, day and time, bike, services, pickup or visit. */
export function bookedParams(name: string, when: string, bike: string, services: string | null, pickup: boolean) {
  return [name, when, bike, services || "Service", pickup ? "We pick up your bike from your address" : "You bring your bike to the workshop"];
}

/**
 * The customer's booking WhatsApp (BOOKING_WHATSAPP, SmartPing API campaigns of 2 approved templates), once per app booking
 * and kind: WA_CAMPAIGN_BOOKED when it is made (name, day and time, bike, services, pickup or visit) and WA_CAMPAIGN_CANCELLED
 * when it is cancelled (name, day and time, bike). Only bookings made or cancelled in the last 30 minutes are queued (switching
 * it on never messages older ones); up to 5 tries. A booking cancelled before its first message went gets none at all.
 */
export async function deliverBookingWhatsapp(db: Db, config: Config, providers: Providers) {
  if (!config.bookingWhatsapp) return 0;
  return tx(db, async (client) => {
    const lock = await one<{ locked: boolean }>(client, "SELECT pg_try_advisory_xact_lock(727004) AS locked");
    if (!lock?.locked) return 0;
    await client.query(
      `INSERT INTO booking_whatsapp (job_card_id, kind)
       SELECT id, 'booked' FROM job_cards WHERE source = 'app' AND created_at > now() - interval '30 minutes'
         AND customer_id NOT IN (SELECT id FROM customers WHERE phone = $1)
       UNION ALL
       SELECT id, 'cancelled' FROM job_cards WHERE source = 'app' AND status = 'cancelled' AND cancelled_at > now() - interval '30 minutes'
         AND customer_id NOT IN (SELECT id FROM customers WHERE phone = $1)
       ON CONFLICT DO NOTHING`,
      [config.reviewPhone],
    );
    const due = await many<{
      job_card_id: string; kind: "booked" | "cancelled"; attempts: number; number: string; status: string; mode: string; slot_start: Date; slot_end: Date;
      phone: string; name: string; make: string; model: string; registration_number: string; services: string | null; booked_sent: boolean | null;
    }>(
      client,
      `SELECT w.job_card_id, w.kind, w.attempts, jc.number, jc.status, jc.mode, jc.slot_start, jc.slot_end, c.phone, c.name,
              v.make, v.model, v.registration_number,
              (SELECT string_agg(s.name, ', ' ORDER BY s.name) FROM job_card_services s WHERE s.job_card_id = jc.id) AS services,
              (SELECT b.sent_at IS NOT NULL AND b.last_error IS NULL FROM booking_whatsapp b WHERE b.job_card_id = jc.id AND b.kind = 'booked') AS booked_sent
       FROM booking_whatsapp w JOIN job_cards jc ON jc.id = w.job_card_id JOIN customers c ON c.id = jc.customer_id JOIN vehicles v ON v.id = jc.vehicle_id
       WHERE w.sent_at IS NULL AND w.attempts < 5 AND w.next_attempt_at <= now()
       ORDER BY w.created_at, w.kind LIMIT 10`,
    );
    let sent = 0;
    for (const row of due) {
      const skip = (why: string) => client.query("UPDATE booking_whatsapp SET sent_at = now(), last_error = $3 WHERE job_card_id = $1 AND kind = $2", [row.job_card_id, row.kind, why]);
      if (row.kind === "booked" && row.status === "cancelled") { await skip("cancelled before its message"); continue; }
      if (row.kind === "cancelled" && row.booked_sent === false) { await skip("its booking message never went"); continue; }
      const name = row.name.trim() || "Customer";
      const when = slotText(new Date(row.slot_start), new Date(row.slot_end), config.TIMEZONE);
      const bike = [row.make, row.model, row.registration_number].map((part) => part.trim()).filter(Boolean).join(" ");
      const params = row.kind === "booked" ? bookedParams(name, when, bike, row.services, row.mode === "pickup") : [name, when, bike];
      try {
        await providers.whatsapp.send(row.phone, row.kind === "booked" ? config.WA_CAMPAIGN_BOOKED : config.WA_CAMPAIGN_CANCELLED, name, params);
        await client.query(
          "UPDATE booking_whatsapp SET sent_at = now(), attempts = attempts + 1, last_error = NULL WHERE job_card_id = $1 AND kind = $2",
          [row.job_card_id, row.kind],
        );
        sent += 1;
      } catch (error) {
        const message = String((error as Error).message ?? error).slice(0, 300);
        console.error(`[booking-whatsapp] ${row.number} ${row.kind}: ${message}`);
        await client.query(
          "UPDATE booking_whatsapp SET attempts = attempts + 1, last_error = $3, next_attempt_at = now() + make_interval(secs => $4) WHERE job_card_id = $1 AND kind = $2",
          [row.job_card_id, row.kind, message, Math.min(1800, 30 * 2 ** row.attempts)],
        );
      }
    }
    return sent;
  });
}

export function startWorker(db: Db, config: Config, providers: Providers) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await deliverWebhooks(db, config);
      await deliverPush(db, config, providers);
      await deliverBookingSms(db, config, providers);
      await deliverBookingWhatsapp(db, config, providers);
    } catch (error) {
      console.error("[worker]", error);
    } finally {
      running = false;
    }
  }, config.WORKER_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
