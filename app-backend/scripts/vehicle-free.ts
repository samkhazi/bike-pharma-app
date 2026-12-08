/**
 * The root word "vehiclefree" of the ERP update (bike-surgeon-erp/update.sh) runs this as the app's user (Sam 8 Dec 9:37 PM IST:
 * a bike number already added in another login of the app cannot be added by its real owner: "That vehicle is registered to
 * another account. Call the workshop to move it.").
 *
 *   node --env-file=<app .env> dist/scripts/vehicle-free.js <bike number>              every login that has that bike now;
 *                                                                                     its last line is KEY=<key>
 *   node --env-file=<app .env> dist/scripts/vehicle-free.js <bike number> free <key>   takes it out of all of them, only when
 *                                                                                     the list is still the one shown
 *
 * The bike goes out of each garage like the app's own "Remove" (the row is archived, not deleted): its bookings, job cards,
 * bills and service history stay as they are. After this the bike number can be added again by its owner. Exit 3: no login
 * has that bike number.
 */
import { createHash } from "node:crypto";
import { loadConfig } from "../src/config.js";
import { createPool, many } from "../src/db.js";
import { describeError } from "../src/errors.js";
import { emit } from "../src/services/events.js";

const [plateArg = "", action = "", keyArg = ""] = process.argv.slice(2);
const plate = plateArg.replace(/[^a-z0-9]/gi, "").toUpperCase();
if (!/^[A-Z0-9]{4,12}$/.test(plate) || !["", "free"].includes(action) || (action === "free" && !/^[0-9a-f]{8}$/.test(keyArg))) {
  console.error("Use: vehicle-free.js <bike number> [free <key>]");
  process.exit(2);
}

type Row = {
  id: string; customer_id: string; phone: string | null; name: string | null; make: string; model: string; created_at: Date;
  jobs: number; open: number;
};

const config = loadConfig();
const db = createPool(config);
const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: config.TIMEZONE, day: "numeric", month: "short", year: "numeric" }).format(new Date(d));
const mask = (p: string | null) => (p ? `******${p.replace(/\D/g, "").slice(-4)}` : "no mobile");

try {
  const list = await many<Row>(db, `
    SELECT v.id, v.customer_id, c.phone, c.name, v.make, v.model, v.created_at,
           (SELECT count(*)::int FROM job_cards j WHERE j.vehicle_id = v.id) AS jobs,
           (SELECT count(*)::int FROM job_cards j WHERE j.vehicle_id = v.id AND j.status NOT IN ('delivered', 'cancelled')) AS open
      FROM vehicles v LEFT JOIN customers c ON c.id = v.customer_id
     WHERE v.registration_number = $1 AND v.archived_at IS NULL
     ORDER BY v.created_at`, [plate]);
  const key = createHash("sha256").update(list.map((v) => v.id).join(",")).digest("hex").slice(0, 8);
  if (!list.length) {
    console.log(`${plate} is not in any login of the app now: its owner can add it.`);
    process.exitCode = 3;
  } else if (action === "") {
    console.log(`${plate} is in ${list.length === 1 ? "this login" : "these logins"} of the app now:`);
    list.forEach((v, i) => {
      const who = [v.name?.trim(), mask(v.phone)].filter(Boolean).join(" · ");
      const jobs = v.jobs ? ` · ${v.jobs} booking${v.jobs === 1 ? "" : "s"}/job card${v.jobs === 1 ? "" : "s"} (they stay)` : "";
      const open = v.open ? ` · ${v.open} still open (it stays open)` : "";
      console.log(`${String(i + 1).padStart(2)}. ${who} · ${[v.make, v.model].filter(Boolean).join(" ")} · added ${day(v.created_at)}${jobs}${open}`);
    });
    console.log(`KEY=${key}`);
  } else if (key !== keyArg) {
    console.log("The list changed in the meantime. Nothing changed. Run the line again.");
    process.exitCode = 1;
  } else {
    for (const v of list) {
      const r = await db.query("UPDATE vehicles SET archived_at = now(), updated_at = now() WHERE id = $1 AND archived_at IS NULL", [v.id]);
      if (r.rowCount) await emit(db, "vehicle.archived", "vehicle", v.id, { customerId: v.customer_id, vehicleId: v.id });
      console.log(`OK      ${plate} is out of the garage of ${mask(v.phone)}`);
    }
    console.log(`OK      ${plate} can be added again in the app (its bookings and job cards stay in the history)`);
  }
} catch (error) {
  console.error(`FAILED  ${describeError(error)}`);
  process.exitCode = 1;
} finally {
  await db.end();
}
