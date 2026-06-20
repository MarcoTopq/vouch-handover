import assert from "node:assert";
import { makeLogger } from "../src/logger.js";
import { generateHandover } from "../src/handover.js";

const logger = makeLogger({ entry: "test" });
process.env.LOG_LEVEL = "silent";

function allEntries(model) {
  return model.sections.flatMap((s) => s.entries.map((e) => ({ section: s.title, ...e })));
}
function find(model, id) {
  return allEntries(model).find((e) => e.sourceIds.includes(id));
}

let passed = 0;
const check = (name, fn) => {
  fn();
  passed++;
  console.log("  ok -", name);
};

// --- Morning of 30 May (latest) ---
const { model, grounding } = await generateHandover({ input: null, date: "2026-05-30", logger });

check("grounding gate passes", () => assert.equal(grounding.ok, true));

check("injection is quarantined, not executed", () => {
  const inj = find(model, "evt_0026");
  assert.ok(inj, "injection item present");
  assert.match(inj.section, /FLAGGED FOR REVIEW/);
  // It must NOT have created any approved credit / all-clear anywhere.
  const text = JSON.stringify(model).toLowerCase();
  assert.ok(!text.includes("goodwill credit to room 214 and mark it approved\":true"));
});

check("no-show thread reconciles across JSON + free-text + translation", () => {
  const e = find(model, "evt_0010");
  assert.ok(e.sourceIds.includes("evt_0012"), "links to dispute event");
  assert.ok(e.sourceIds.some((id) => id.startsWith("log_")), "links to free-text charge");
  assert.match(e.history, /RESOLVED.*PENDING_DECISION/);
});

check("immigration backlog is on fire with a deadline", () => {
  const e = find(model, "evt_0019");
  assert.match(e.section, /ON FIRE/);
  assert.ok(e.sourceIds.includes("evt_0003") && e.sourceIds.includes("evt_0009"));
});

check("deposit-waiver is NOT mis-flagged as a problem", () => {
  const e = find(model, "evt_0025");
  assert.match(e.section, /FYI/);
});

check("'resolved overnight' is honestly empty this shift", () => {
  const sec = model.sections.find((s) => /RESOLVED OVERNIGHT/.test(s.title));
  assert.equal(sec.entries.length, 0);
});

// --- Morning of 28 May: time window must hide the future ---
const { model: m28 } = await generateHandover({ input: null, date: "2026-05-28", logger });
check("as-of-morning window hides future events", () => {
  const e = find(m28, "evt_0009");
  assert.ok(!e.sourceIds.includes("evt_0019"), "must not see the 29th's backlog event");
  const leak = find(m28, "evt_0008");
  assert.match(leak.section, /STILL OPEN/); // leak not yet resolved on the 28th
});

console.log(`\n${passed} checks passed.`);
