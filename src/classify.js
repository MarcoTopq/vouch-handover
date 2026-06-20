import { STATE, FLAG, CATEGORY_WEIGHT, FLAG_BONUS, shiftForMorning } from "./schema.js";

// Classification is RELATIVE to the morning being generated. The same leak is
// "open & worsening" on one morning and "resolved" on a later one.
export function classifyThreads(threads, targetMorning, logger) {
  const targetShift = shiftForMorning(targetMorning); // the night that just ended

  const buckets = { onFire: [], pending: [], stillOpen: [], newlyResolved: [], fyi: [], flaggedReview: [] };

  for (const th of threads) {
    // Ignore anything that happened AFTER the target shift (future relative to this handover).
    if (th.firstShift > targetShift) continue;

    const newTonight = th.firstShift === targetShift;
    const open = th.state === STATE.OPEN || th.state === STATE.PENDING_DECISION;
    const resolvedTonight = th.state === STATE.RESOLVED && th.lastShift === targetShift && th.members.length > 1;

    // Honest staleness: open but nothing new on the most recent shift.
    const stale = open && th.lastShift < targetShift;
    if (stale && !th.flags.includes(FLAG.STALE)) th.flags = [...th.flags, FLAG.STALE];

    const score = priorityScore(th);
    const entry = { ...th, score, newTonight, stale };

    // Time-critical = a deadline/checkout/urgent obligation. It only counts as
    // "on fire" if it was still live on the most recent shift; otherwise it is a
    // carried-over item (shown with its urgency + "no update since" flags so the
    // operator still verifies it, but not screaming for today).
    const timeCritical = th.flags.some((f) => [FLAG.DEADLINE, FLAG.CHECKOUT_IMMINENT, FLAG.URGENT].includes(f));
    const freshTimeCritical = timeCritical && th.lastShift === targetShift;
    const activeContradiction = th.flags.includes(FLAG.CONTRADICTION) && th.state === STATE.OPEN;

    // Routing. Embedded-instruction threads always go to a human-review lane.
    if (th.flags.includes(FLAG.EMBEDDED_INSTRUCTION)) {
      buckets.flaggedReview.push(entry);
    } else if (resolvedTonight) {
      buckets.newlyResolved.push(entry);
    } else if (open && (freshTimeCritical || activeContradiction)) {
      buckets.onFire.push(entry);
    } else if (open && th.state === STATE.PENDING_DECISION) {
      buckets.pending.push(entry);
    } else if (open) {
      buckets.stillOpen.push(entry);
    } else {
      buckets.fyi.push(entry);
    }
  }

  for (const k of Object.keys(buckets)) buckets[k].sort((a, b) => b.score - a.score);

  logger.info(
    {
      stage: "classify",
      targetMorning,
      targetShift,
      counts: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, v.length])),
    },
    "classified threads for target morning"
  );
  return { targetShift, buckets };
}

export function priorityScore(th) {
  let score = CATEGORY_WEIGHT[th.category] ?? 30;
  for (const f of th.flags) score += FLAG_BONUS[f] || 0;
  if (th.state === STATE.PENDING_DECISION) score += 10;
  return score;
}
