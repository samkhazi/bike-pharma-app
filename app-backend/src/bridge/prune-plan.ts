/**
 * Which app job cards and bookings to take out because they were deleted in the shop's database (Sam, 2 Dec 2026: a job
 * card or booking deleted there must go from the customer app too). Pure: prune.ts asks both databases and does what this says.
 *
 * A row counts as deleted only when two checks at least `gapMs` apart both miss it (one slow or half answer never deletes),
 * and nothing at all is taken when too many are missing at once (a wrong or emptied database is no reason to empty the app).
 */

/** "jc:<old job card id>" or "bk:<old booking id>" -> when it was first missed (ms). */
export type PruneMemory = Record<string, number>;

export type PrunePlan = {
  /** keys missing in two checks far enough apart: take these out */
  remove: string[];
  /** what to remember for the next check (only the keys missing now) */
  memory: PruneMemory;
  /** set when too many are missing at once: nothing is taken and the memory stays as it was */
  refused: string | null;
};

export const PRUNE_LIMITS = { gapMs: 4.5 * 60_000, maxMissing: 25, halfFrom: 20 };

export function prunePlan(checked: number, missing: string[], memory: PruneMemory, now: number, limits = PRUNE_LIMITS): PrunePlan {
  const gone = [...new Set(missing)];
  if (gone.length > limits.maxMissing || (checked >= limits.halfFrom && gone.length * 2 > checked)) {
    return { remove: [], memory, refused: `${gone.length} of ${checked} are missing in the shop's database at once, so none is taken out of the app` };
  }
  const next: PruneMemory = {};
  const remove: string[] = [];
  for (const key of gone) {
    const seen = memory[key];
    const first = typeof seen === "number" && Number.isFinite(seen) && seen <= now ? seen : now;
    next[key] = first;
    if (now - first >= limits.gapMs) remove.push(key);
  }
  return { remove, memory: next, refused: null };
}

/** The memory as kept in bridge_state (anything unreadable starts again empty). */
export function memoryOf(text: string | null): PruneMemory {
  try {
    const value = JSON.parse(text ?? "{}") as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter(([key, at]) => /^(jc|bk):\d+$/.test(key) && typeof at === "number"));
  } catch {
    return {};
  }
}
