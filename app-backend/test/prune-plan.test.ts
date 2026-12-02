/** Deleted in the shop, gone from the app: which rows go, and when nothing goes (src/bridge/prune-plan.ts; no database). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { memoryOf, PRUNE_LIMITS, prunePlan } from "../src/bridge/prune-plan.js";

test("deleted in the shop: taken out only after two checks 5 minutes apart; nothing when many are missing at once", () => {
  const t0 = 1_800_000_000_000;
  let p = prunePlan(10, ["jc:3101", "bk:7"], {}, t0);
  assert.deepEqual(p, { remove: [], memory: { "jc:3101": t0, "bk:7": t0 }, refused: null }, "first check: only noted");
  p = prunePlan(10, ["jc:3101", "bk:7"], p.memory, t0 + 60_000);
  assert.deepEqual(p.remove, [], "a minute later: not yet");
  p = prunePlan(10, ["jc:3101", "jc:3101"], p.memory, t0 + 5 * 60_000);
  assert.deepEqual(p.remove, ["jc:3101"], "5 minutes later: it goes");
  assert.deepEqual(p.memory, { "jc:3101": t0 }, "the booking is in the shop again: forgotten");

  const many = Array.from({ length: PRUNE_LIMITS.maxMissing + 1 }, (_, i) => `jc:${i + 1}`);
  p = prunePlan(1000, many, { "jc:1": t0 }, t0 + 10 * 60_000);
  assert.deepEqual(p.remove, []);
  assert.match(String(p.refused), /26 of 1000 are missing/);
  assert.deepEqual(p.memory, { "jc:1": t0 }, "refused: the memory stays as it was");
  assert.ok(prunePlan(20, many.slice(0, 11), {}, t0).refused, "more than half of 20");
  assert.equal(prunePlan(20, many.slice(0, 10), {}, t0).refused, null, "half of 20 is fine");
  assert.equal(prunePlan(3, ["jc:1", "jc:2", "jc:3"], {}, t0).refused, null, "three test job cards deleted: fine");

  assert.deepEqual(prunePlan(3, ["jc:1"], { "jc:1": t0 + 3_600_000 }, t0).memory, { "jc:1": t0 }, "a clock that went back starts again");
  assert.deepEqual(memoryOf('{"jc:1": 5, "bad": 1, "bk:2": "x", "bk:3": 7}'), { "jc:1": 5, "bk:3": 7 });
  assert.deepEqual(memoryOf("nonsense"), {});
  assert.deepEqual(memoryOf("[1]"), {});
  assert.deepEqual(memoryOf(null), {});
});
