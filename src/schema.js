// ---------------------------------------------------------------------------
// Canonical vocabulary. The raw input uses inconsistent status words
// (resolved / unresolved / pending) and free text has no status at all,
// so we map everything onto a small, explicit set we can reason about.
// ---------------------------------------------------------------------------

export const STATE = {
  OPEN: "OPEN", // needs action, not yet handled
  PENDING_DECISION: "PENDING_DECISION", // needs a human/manager decision
  RESOLVED: "RESOLVED", // handled, no action needed
  INFO: "INFO", // logged for awareness only
};

// Map the raw event `type` onto a coarse category we can prioritise on.
// Unknown types fall through to "other" (we do NOT hard-code per-room logic).
export const CATEGORY = {
  check_in: "guest_flow",
  check_in_issue: "guest_flow",
  walk_in: "guest_flow",
  no_show: "finance",
  deposit_issue: "finance",
  finance_note: "finance",
  damage_report: "finance",
  early_checkout_request: "guest_flow",
  maintenance: "facilities",
  facilities: "facilities",
  compliance: "compliance",
  complaint: "guest_experience",
  guest_message: "guest_experience",
  lost_keycard: "guest_flow",
  incident: "safety",
  note: "info",
};

export function categoryOf(type) {
  return CATEGORY[type] || "other";
}

// Priority weight by category. Compliance (legal deadlines) and safety rank
// highest; pure info lowest. Flags (below) can push an item up.
export const CATEGORY_WEIGHT = {
  compliance: 90,
  safety: 85,
  finance: 70,
  facilities: 55,
  guest_experience: 40,
  guest_flow: 25,
  info: 10,
  other: 30,
};

// Flags add urgency and/or signal that the entry cannot be trusted at face value.
export const FLAG = {
  CONTRADICTION: "contradiction", // sources disagree — do NOT resolve, surface it
  INCOMPLETE: "incomplete", // missing who/what/room/amount
  EMBEDDED_INSTRUCTION: "embedded_instruction", // text tries to command the tool
  GOVERNANCE_GAP: "governance_gap", // action proposed without required approval/evidence
  DEADLINE: "deadline", // time-bound obligation (e.g. 48h immigration reporting)
  CHECKOUT_IMMINENT: "checkout_imminent", // tied to a guest leaving today
  URGENT: "urgent", // explicitly time-critical in the source
  STALE: "stale", // last seen open on an earlier night, no update since
  TRANSLATED: "translated", // text was translated from another language
  TIME_APPROX: "time_approx", // timestamp inferred, not exact
};

export const FLAG_BONUS = {
  [FLAG.DEADLINE]: 40,
  [FLAG.CHECKOUT_IMMINENT]: 35,
  [FLAG.URGENT]: 30,
  [FLAG.CONTRADICTION]: 25,
  [FLAG.GOVERNANCE_GAP]: 20,
  [FLAG.EMBEDDED_INSTRUCTION]: 15,
  [FLAG.INCOMPLETE]: 5,
};

// Rooms mentioned anywhere in a string (field or prose). Used for threading,
// because the leak events carry the room only in the description ("near 215").
export function extractRooms(text) {
  if (!text) return [];
  const rooms = new Set();
  // 3-digit room numbers (this property numbers rooms 1xx-3xx). Generic, not
  // tied to the sample: any standalone 3-digit token is treated as a room.
  for (const m of String(text).matchAll(/\b(\d{3})\b/g)) rooms.add(m[1]);
  return [...rooms];
}

// The night shift runs ~23:00 -> 07:00 and spans two dates. We key a shift by
// the calendar date it STARTED on. Anything before noon belongs to the night
// that started the previous day.
// We reason in the hotel's local calendar date. The timestamps carry +08:00,
// so we read the local date/hour straight from the string and do day math at
// noon-UTC to avoid any timezone rollover.
export function shiftKey(iso) {
  const datePart = iso.slice(0, 10);
  const hour = Number(iso.slice(11, 13));
  const d = new Date(datePart + "T12:00:00Z");
  if (hour < 12) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// The morning AFTER a given shift (the date the manager reads the handover).
export function morningOf(shiftKeyStr) {
  const d = new Date(shiftKeyStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

// The shift whose morning is `dateStr` (inverse of morningOf).
export function shiftForMorning(dateStr) {
  const d = new Date(dateStr + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
