import { many } from "../db.js";
import { deleteJobCard } from "../services/delete-booking.js";
import { getState, setState } from "./inventory.js";
import { int, sqlIds } from "./old-db.js";
import { memoryOf, prunePlan } from "./prune-plan.js";
import type { BridgeDeps } from "./sync.js";

/**
 * 8. Deleted in the shop, gone from the app (BRIDGE_PRUNE=on; Sam, 2 Dec 2026). Every 5 minutes the bridge looks whether
 *    the shop's database still has
 *    - the old job card of each app job card copied from it, and
 *    - the old booking of each app booking in its booking list that is not a job card there yet (booked, rider on the way,
 *      picked up).
 *    One missing in two checks (5 minutes apart) is deleted in the app the way the root word "appdelete" deletes it
 *    (services/delete-booking.ts): with its notifications, review and warranties; the customer and the bike stay.
 *    Never one with a bill, wallet money or a referral reward in the app, and nothing when many are missing at once or the
 *    shop's table looks empty or replaced (prune-plan.ts). The old database is only read.
 */

const SYSTEM = "old_bs";
const EVERY_MS = 5 * 60_000;
const NOT_TIED = `NOT EXISTS (SELECT 1 FROM invoices i WHERE i.job_card_id = jc.id)
  AND NOT EXISTS (SELECT 1 FROM wallet_transactions w WHERE w.job_card_id = jc.id)
  AND NOT EXISTS (SELECT 1 FROM referrals r WHERE r.rewarded_job_card_id = jc.id)`;

type Candidate = { id: string; number: string; old_id: string };

export async function pruneDeleted(deps: BridgeDeps, now = Date.now()): Promise<number> {
  const { db, old } = deps;
  if (!old) return 0;
  const last = Number((await getState(db, "prune_checked_at")) ?? 0);
  if (last && last <= now && now - last < EVERY_MS) return 0;
  await setState(db, "prune_checked_at", String(now));

  const jobs = await many<Candidate>(db,
    `SELECT jc.id, jc.number, er.external_id AS old_id FROM external_references er JOIN job_cards jc ON jc.id::text = er.entity_id
     WHERE er.entity_type = 'job_card' AND er.system = $1 AND er.external_id ~ '^[0-9]{1,15}$' AND ${NOT_TIED}`, [SYSTEM]);
  const bookings = await many<Candidate>(db,
    `SELECT jc.id, jc.number, b.old_booking_id::text AS old_id FROM bridge_booking_requests b JOIN job_cards jc ON jc.id = b.job_card_id
     WHERE b.old_booking_id IS NOT NULL AND jc.status IN ('booked', 'rider_assigned', 'picked_up')
       AND NOT EXISTS (SELECT 1 FROM external_references er WHERE er.entity_type = 'job_card' AND er.system = $1 AND er.entity_id = jc.id::text)
       AND ${NOT_TIED}`, [SYSTEM]);

  // which of them the shop still has; its table must look whole (its newest id near the newest one the app knows)
  const missing: string[] = [];
  const look = async (table: string, kind: string, rows: Candidate[], newestSeen: number) => {
    if (!rows.length) return;
    const top = int((await old.select(table, { m: "MAX(id)" }))[0]?.m);
    if (!top || top < newestSeen - 500) {
      throw new Error(`the shop's ${table} looks empty or replaced (newest #${top}, the app knows #${newestSeen}), so nothing is taken out of the app`);
    }
    const ids = rows.map((row) => int(row.old_id));
    const found = new Set<number>();
    for (let i = 0; i < ids.length; i += 500) {
      for (const row of await old.select(table, { id: "id" }, `id IN (${sqlIds(ids.slice(i, i + 500))})`)) found.add(int(row.id));
    }
    for (const id of ids) if (!found.has(id)) missing.push(`${kind}:${id}`);
  };
  await look("job_card", "jc", jobs, Math.max(Number((await getState(db, "old_job_card_last_id")) ?? 0), ...jobs.map((row) => int(row.old_id))));
  await look("a_service_bookings", "bk", bookings, Math.max(0, ...bookings.map((row) => int(row.old_id))));

  const plan = prunePlan(jobs.length + bookings.length, missing, memoryOf(await getState(db, "prune_missing")), now);
  if (plan.refused) throw new Error(plan.refused);
  await setState(db, "prune_missing", JSON.stringify(plan.memory));
  if (!plan.remove.length) return 0;

  const byKey = new Map<string, Candidate>([
    ...jobs.map((row) => [`jc:${int(row.old_id)}`, row] as const),
    ...bookings.map((row) => [`bk:${int(row.old_id)}`, row] as const),
  ]);
  let log: { at: string; what: string }[] = [];
  try {
    log = JSON.parse((await getState(db, "prune_log")) ?? "[]");
    if (!Array.isArray(log)) log = [];
  } catch {
    log = [];
  }
  let removed = 0;
  for (const key of plan.remove) {
    const row = byKey.get(key);
    if (!row) continue;
    const what = key.startsWith("jc:") ? `job card #${key.slice(3)}` : `booking #${key.slice(3)}`;
    try {
      const done = await deleteJobCard(db, row.id);
      removed += 1;
      log.unshift({ at: new Date(now).toISOString(), what: `${done.number}: ${what} deleted in the shop` });
      deps.log?.(`[bridge] ${done.number} taken out of the app: ${what} was deleted in the shop`);
    } catch (error) {
      deps.log?.(`[bridge] ${row.number} kept: ${(error as Error).message}`);
    }
  }
  if (removed) await setState(db, "prune_log", JSON.stringify(log.slice(0, 50)));
  return removed;
}
