/**
 * The root word "appdelete" of the ERP update (bike-surgeon-erp/update.sh) runs this as the app's user (Sam 1 Dec: test
 * bookings and job cards deleted in phpMyAdmin still showed in the app, because the app keeps its own copy).
 *
 *   node --env-file=<app .env> dist/scripts/booking-delete.js <10-digit mobile>                  the customer's bookings and
 *                                                                                                job cards in the app, numbered
 *   node --env-file=<app .env> dist/scripts/booking-delete.js <10-digit mobile> show <N>         number N of that list; its
 *                                                                                                last line is KEY=<key>
 *   node --env-file=<app .env> dist/scripts/booking-delete.js <10-digit mobile> delete <N> <key>  deletes number N, only when
 *                                                                                                it is still the one shown
 *
 * A deleted app booking that is also in the old booking list is marked cancelled there (OLD_DB_WRITE=on), like a booking the
 * customer cancels, so the pickup page stops ringing for it. A job card with a bill, wallet money or a referral reward is never
 * deleted. Exit 3: the customer has nothing in the app.
 */
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db.js";
import { describeError } from "../src/errors.js";
import { createOldDb, int } from "../src/bridge/old-db.js";
import { customerJobCards, deleteJobCard, DeleteRefused, type CustomerJobCard } from "../src/services/delete-booking.js";

const [phoneArg = "", action = "", nArg = "", keyArg = ""] = process.argv.slice(2);
const digits = phoneArg.replace(/\D/g, "").slice(-10);
if (!/^[6-9]\d{9}$/.test(digits) || !["", "show", "delete"].includes(action) || (action !== "" && !/^\d{1,2}$/.test(nArg))
  || (action === "delete" && !/^[0-9a-f]{8}$/.test(keyArg))) {
  console.error("Use: booking-delete.js <10-digit mobile> [show <N> | delete <N> <key>]");
  process.exit(2);
}

const config = loadConfig();
const db = createPool(config);
const zone = config.TIMEZONE;
const masked = `******${digits.slice(-4)}`;
const at = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(d));
const STATUS: Record<string, string> = {
  booked: "Booked", rider_assigned: "Pickup accepted", picked_up: "Picked up", at_workshop: "Job card created", in_service: "Servicing",
  job_closed: "Service complete", delivered: "Delivered", cancelled: "Cancelled",
};
const line = (j: CustomerJobCard, n: number) => {
  const bike = [j.make, j.model, j.registration_number].map((part) => (part ?? "").trim()).filter(Boolean).join(" ");
  const kind = j.source === "app" ? `App booking ${j.number} for ${at(j.slot_start)}` : `Job card ${j.number} made ${at(j.created_at)}`;
  const old = [j.old_booking ? `Booking #${j.old_booking}` : "", j.old_job_card ? `old job card #${j.old_job_card}` : ""].filter(Boolean).join(", ");
  return `${String(n).padStart(2)}. ${kind} · ${bike || "bike"} · ${STATUS[j.status] ?? j.status}${old ? ` · ${old}` : ""}`;
};
const keyOf = (j: CustomerJobCard) => j.id.replace(/-/g, "").slice(0, 8);

try {
  const list = await customerJobCards(db, digits, 10);
  if (!list.length) {
    console.log(`${masked} has no booking or job card in the app.`);
    process.exitCode = 3;
  } else if (action === "") {
    console.log(`Bookings and job cards of ${masked} in the app (newest first):`);
    list.forEach((j, i) => console.log(line(j, i + 1)));
  } else {
    const n = Number(nArg), pick = list[n - 1];
    if (!pick) {
      console.log(`There is no number ${n} in the list. Nothing deleted.`);
      process.exitCode = 3;
    } else if (action === "show") {
      console.log(`This one goes out of the app (the customer and the bike stay):`);
      console.log(line(pick, n));
      console.log(`KEY=${keyOf(pick)}`);
    } else if (keyOf(pick) !== keyArg) {
      console.log("The list changed in the meantime (a new booking?). Nothing deleted. Run the line again.");
      process.exitCode = 1;
    } else {
      const done = await deleteJobCard(db, pick.id);
      console.log(`OK      ${done.number} is deleted from the app (with its ${done.notifications} notifications)`);
      if (done.oldBooking) {
        if (config.OLD_DB_WRITE === "on" && config.OLD_DB_USER) {
          const old = createOldDb({
            host: config.OLD_DB_HOST, port: config.OLD_DB_PORT, user: config.OLD_DB_USER, password: config.OLD_DB_PASS ?? "",
            database: config.OLD_DB_BS, publicKey: config.OLD_DB_PUBKEY === "1", bin: config.MYSQL_BIN,
            writeUser: config.OLD_DB_WRITE_USER, writePassword: config.OLD_DB_WRITE_PASS,
          });
          try {
            // a row already deleted in phpMyAdmin, or already converted into a job card, stays as it is
            await old.write(`UPDATE a_service_bookings SET status = 'cancelled' WHERE id = ${int(done.oldBooking)} AND status NOT IN ('converted', 'cancelled')`);
            console.log(`OK      Booking #${done.oldBooking} in the old booking list is marked cancelled (if it is still there)`);
          } catch (error) {
            console.log(`NOTE    Booking #${done.oldBooking} in the old booking list could not be marked cancelled (${describeError(error)}). Delete it in phpMyAdmin.`);
          }
        } else {
          console.log(`NOTE    Booking #${done.oldBooking} is still in the old booking list: delete it in phpMyAdmin if you want it gone there too.`);
        }
      }
    }
  }
} catch (error) {
  console.error(error instanceof DeleteRefused ? `NOT DELETED  ${error.message}` : `FAILED  ${describeError(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
