/**
 * Taking a booking (job card) out of the app for good: the root word "appdelete" of the ERP update (Sam 1 Dec: test bookings
 * and job cards deleted in phpMyAdmin still showed in the app). The app keeps its own copy of every booking and job card, so a
 * delete in the old billing database never reaches it.
 *
 * Gone with the job card: its services, status history, extras, photos' rows, the booking SMS / WhatsApp queue and the old
 * booking list link (ON DELETE CASCADE), and here its notifications, review, warranties, the old site's id link and its
 * waiting integration events. The customer and the bike stay. A job card with a bill, wallet money or a referral reward is
 * never deleted (money is tied to it).
 */
import { many, one, tx, type Db, type Queryable } from "../db.js";

export type CustomerJobCard = {
  id: string;
  number: string;
  status: string;
  source: string;
  mode: string;
  slot_start: Date;
  slot_end: Date;
  created_at: Date;
  make: string;
  model: string;
  registration_number: string;
  services: string | null;
  old_job_card: string | null;
  old_booking: number | null;
};

/** The customer's job cards in the app (bookings made in the app and the ones copied from the workshop), newest first. */
export function customerJobCards(db: Queryable, phone10: string, limit = 10) {
  return many<CustomerJobCard>(
    db,
    `SELECT jc.id, jc.number, jc.status, jc.source, jc.mode, jc.slot_start, jc.slot_end, jc.created_at, v.make, v.model, v.registration_number,
            (SELECT string_agg(s.name, ', ' ORDER BY s.name) FROM job_card_services s WHERE s.job_card_id = jc.id) AS services,
            (SELECT er.external_id FROM external_references er
              WHERE er.entity_type = 'job_card' AND er.entity_id = jc.id::text AND er.system = 'old_bs' LIMIT 1) AS old_job_card,
            (SELECT b.old_booking_id FROM bridge_booking_requests b WHERE b.job_card_id = jc.id) AS old_booking
     FROM job_cards jc JOIN customers c ON c.id = jc.customer_id JOIN vehicles v ON v.id = jc.vehicle_id
     WHERE right(regexp_replace(c.phone, '[^0-9]', '', 'g'), 10) = $1
     ORDER BY jc.created_at DESC, jc.number DESC LIMIT $2`,
    [phone10, limit],
  );
}

export class DeleteRefused extends Error {}

export type DeletedJobCard = { number: string; oldBooking: number | null; notifications: number };

/** Deletes one job card and what belongs only to it, in one transaction; refuses when money is tied to it. */
export function deleteJobCard(db: Db, jobCardId: string): Promise<DeletedJobCard> {
  return tx(db, async (client) => {
    const job = await one<{ number: string }>(client, "SELECT number FROM job_cards WHERE id = $1 FOR UPDATE", [jobCardId]);
    if (!job) throw new DeleteRefused("This booking is not in the app any more.");
    const tied = await one<{ bills: number; money: number }>(
      client,
      `SELECT (SELECT count(*) FROM invoices WHERE job_card_id = $1)::int AS bills,
              ((SELECT count(*) FROM wallet_transactions WHERE job_card_id = $1) + (SELECT count(*) FROM referrals WHERE rewarded_job_card_id = $1))::int AS money`,
      [jobCardId],
    );
    if (tied && tied.bills > 0) throw new DeleteRefused(`${job.number} has a bill in the app, so it is not deleted.`);
    if (tied && tied.money > 0) throw new DeleteRefused(`${job.number} has wallet money or a referral reward tied to it, so it is not deleted.`);
    const link = await one<{ old_booking_id: number | null }>(client, "SELECT old_booking_id FROM bridge_booking_requests WHERE job_card_id = $1", [jobCardId]);
    const notes = await client.query("DELETE FROM notifications WHERE job_card_id = $1", [jobCardId]);
    await client.query("DELETE FROM reviews WHERE job_card_id = $1", [jobCardId]);
    await client.query("DELETE FROM warranties WHERE job_card_id = $1", [jobCardId]);
    // the old site's id link: without it the bridge never follows (or brings back) this job card again
    await client.query("DELETE FROM external_references WHERE entity_type = 'job_card' AND entity_id = $1", [jobCardId]);
    await client.query("DELETE FROM integration_events WHERE entity_type = 'job_card' AND entity_id = $1 AND delivered_at IS NULL", [jobCardId]);
    await client.query("DELETE FROM job_cards WHERE id = $1", [jobCardId]);
    return { number: job.number, oldBooking: link?.old_booking_id ?? null, notifications: notes.rowCount ?? 0 };
  });
}
