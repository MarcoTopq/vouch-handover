import { STATE, FLAG } from "./schema.js";

// An item "carries" across nights if it is an open obligation or an unresolved
// issue. Resolved transactional events (a smooth check-in) do not — they are FYI.
function isCarryable(item) {
  if (item.flags.includes(FLAG.CONTRADICTION)) return true;
  if (item.state === STATE.OPEN || item.state === STATE.PENDING_DECISION) return true;
  return ["facilities", "finance", "compliance", "safety"].includes(item.category);
}

function primarySubject(item) {
  return item.room || item.subjects[0] || null;
}

function threadKeyFor(item) {
  // Compliance is a single operational stream (the immigration scanner/backlog),
  // even though individual events name different rooms.
  if (item.category === "compliance") return "stream:compliance";
  const sub = primarySubject(item);
  if (sub) return `room:${sub}`;
  return `stream:${item.category}`;
}

// Opposing signals used for a lightweight contradiction check. We only FLAG —
// we never decide which side is true. That is the operator's call. Patterns are
// deliberately narrow to avoid false positives (e.g. "not settled" is NOT a
// "charge applied" claim).
const PRESENT = /in-?house|checked in|still in|occupied/i;
const ABSENT = /not slept in|no luggage|door ajar|vacated|checked out early|nobody'?s been/i;
const CHARGE_APPLIED = /\bcharged\b|considers it settled|charge applied/i;
const CHARGE_DISPUTED = /\bdisputes?\b|wants? .* reversed|claims? .*cancel/i;

function detectContradiction(members) {
  const text = members.map((m) => `${m.text} ${m.translation || ""}`).join(" \u2022 ");
  const present = PRESENT.test(text);
  const absent = ABSENT.test(text);
  const applied = CHARGE_APPLIED.test(text);
  const disputed = CHARGE_DISPUTED.test(text);
  return (present && absent) || (applied && disputed);
}

export function buildThreads(items, logger) {
  const threads = new Map();

  // Pass 1: seed threads from carryable items.
  for (const item of items) {
    if (!isCarryable(item)) continue;
    const key = threadKeyFor(item);
    if (!threads.has(key)) threads.set(key, { key, members: [], context: [] });
    threads.get(key).members.push(item);
  }

  // Pass 2: attach non-carryable items as CONTEXT to a room thread they relate to
  // (e.g. the original check-in that a later "room looks vacated" note contradicts).
  for (const item of items) {
    if (isCarryable(item)) continue;
    const sub = primarySubject(item);
    const key = sub ? `room:${sub}` : null;
    if (key && threads.has(key)) {
      threads.get(key).context.push(item);
    } else {
      // Standalone FYI item -> its own singleton thread.
      const soloKey = `solo:${item.id}`;
      threads.set(soloKey, { key: soloKey, members: [item], context: [], fyi: true });
    }
  }

  // Finalise each thread: sort, derive state from the latest member, flag contradictions.
  const out = [];
  for (const th of threads.values()) {
    const all = [...th.members, ...th.context].sort((a, b) => a.ts.localeCompare(b.ts));
    const latest = [...th.members].sort((a, b) => a.ts.localeCompare(b.ts)).at(-1) || all.at(-1);
    const flags = new Set(all.flatMap((m) => m.flags));
    if (detectContradiction(all)) flags.add(FLAG.CONTRADICTION);
    out.push({
      key: th.key,
      fyi: Boolean(th.fyi),
      room: th.key === "stream:compliance" ? null : latest.room || (all.find((m) => m.room) || {}).room || null,
      category: latest.category,
      members: all,
      firstSeen: all[0].ts,
      firstShift: all[0].shift,
      lastSeen: latest.ts,
      lastShift: latest.shift,
      state: latest.state,
      flags: [...flags],
    });
  }

  const contradictions = out.filter((t) => t.flags.includes(FLAG.CONTRADICTION));
  logger.info(
    { stage: "threads", threads: out.length, contradictions: contradictions.map((t) => t.key) },
    "built threads"
  );
  return out;
}
