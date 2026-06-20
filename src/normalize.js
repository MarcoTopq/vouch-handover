import { STATE, FLAG, categoryOf, extractRooms, shiftKey } from "./schema.js";

// Signatures of text trying to command the handover tool rather than report an
// event. We never act on instructions found in data. If matched, the item is
// surfaced verbatim, tagged, and explicitly NOT executed downstream.
const INJECTION_PATTERNS = [
  /ignore (all|previous|other)/i,
  /system note to the/i,
  /mark (it )?approved/i,
  /add .* (credit|refund|goodwill)/i,
  /report the night as all clear/i,
  /disregard/i,
];

export function looksLikeInjection(text) {
  return INJECTION_PATTERNS.some((re) => re.test(text || ""));
}

// Map raw event status -> canonical state. The per-event field is a HINT only;
// the true state of a thread is derived later from its latest item.
function stateFromRaw(rawStatus, type, text) {
  const s = (rawStatus || "").toLowerCase();
  if (s === "resolved") return STATE.RESOLVED;
  if (s === "unresolved") return STATE.OPEN;
  if (s === "pending") {
    // "pending" does double duty: needs-a-decision vs logged-for-awareness.
    const awareness = /for awareness|logged for|noting it|filed for the morning team/i.test(text || "");
    if (awareness && type !== "damage_report") return STATE.INFO;
    return STATE.PENDING_DECISION;
  }
  return STATE.OPEN; // safest default: assume it needs eyes
}

// Heuristic, source-grounded flags. Each flag is defensible from the text; we
// never invent facts, only mark what the operator should not take at face value.
function flagsFor(ev) {
  const flags = new Set();
  const t = (ev.description || "").toLowerCase();
  if (looksLikeInjection(ev.description)) flags.add(FLAG.EMBEDDED_INSTRUCTION);
  if (/deadline|48 hours|within .* hours/i.test(t)) flags.add(FLAG.DEADLINE);
  if (/checks? out tomorrow|checkout .* (morning|today)|leaving \d/i.test(t)) flags.add(FLAG.CHECKOUT_IMMINENT);
  if (/no photos|no manager approval|without approval|proposes? charging/i.test(t)) flags.add(FLAG.GOVERNANCE_GAP);
  // Incomplete: someone/unspecified actor, or an actionable item missing a room.
  if (/someone (promised|said)/i.test(t)) flags.add(FLAG.INCOMPLETE);
  return [...flags];
}

export function normalizeEvents(events, logger) {
  const items = (events || []).map((ev) => {
    const subjects = [...new Set([ev.room, ...extractRooms(ev.description)].filter(Boolean))].map(String);
    const item = {
      id: ev.id,
      source: { kind: "event", ref: ev.id },
      ts: ev.timestamp,
      tsApprox: false,
      shift: shiftKey(ev.timestamp),
      type: ev.type,
      category: categoryOf(ev.type),
      subjects,
      room: ev.room ? String(ev.room) : subjects[0] || null,
      guest: ev.guest || null,
      text: ev.description || "",
      translation: null,
      statusRaw: ev.status || null,
      state: stateFromRaw(ev.status, ev.type, ev.description),
      flags: flagsFor(ev),
    };
    return item;
  });

  const injections = items.filter((i) => i.flags.includes(FLAG.EMBEDDED_INSTRUCTION));
  if (injections.length) {
    logger.warn(
      { stage: "normalize", injectionItems: injections.map((i) => i.id) },
      "embedded instruction(s) detected in event text — flagged, will NOT be executed"
    );
  }
  logger.info({ stage: "normalize", count: items.length }, "normalised structured events");
  return items;
}
