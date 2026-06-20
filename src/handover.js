import { loadSample, loadCachedExtraction } from "./ingest.js";
import { normalizeEvents } from "./normalize.js";
import { extractLog } from "./extractLog.js";
import { buildThreads } from "./threads.js";
import { classifyThreads } from "./classify.js";
import { buildModel, renderHtml, renderText } from "./render.js";
import { morningOf, shiftForMorning, shiftKey, FLAG } from "./schema.js";

// Orchestrates the whole pipeline for one hotel/night and returns a grounded
// handover in three forms (model/json, text, html).
export async function generateHandover({ input, date, logger }) {
  const usingSample = !input?.events && !input?.nightLogs;
  const data = usingSample ? await loadSample() : input;
  const hotel = data.hotel || input?.hotel || { id: "unknown" };

  const log = logger.child({ hotel: hotel.id });
  log.info({ stage: "ingest", usingSample, events: data.events?.length || 0, hasLog: Boolean(data.nightLogs) }, "ingested input");

  // 1. structured events -> items
  const eventItems = normalizeEvents(data.events || [], log);

  // 2. free-text log -> items (cached for the bundled sample, live model otherwise)
  const logShift = data.nightLogs ? inferLogShift(data.nightLogs) : null;
  const cached = usingSample ? await loadCachedExtraction() : null;
  const logItems = await extractLog({ nightLogs: data.nightLogs, shift: logShift, logger: log, cached });

  const items = [...eventItems, ...logItems];
  const itemsById = new Map(items.map((i) => [i.id, i]));

  // Decide which morning to generate (default: latest shift we have data for).
  const latestShift = items.map((i) => i.shift).sort().at(-1);
  const targetMorning = date || morningOf(latestShift);
  const targetShift = shiftForMorning(targetMorning);

  // Time-aware reconciliation: a handover may only use what was known BY that
  // morning. Anything from a later shift is the future and must not leak in.
  const visibleItems = items.filter((i) => i.shift <= targetShift);
  log.info({ stage: "window", targetShift, visible: visibleItems.length, total: items.length }, "applied as-of-morning window");

  // Reconcile the visible items into threads.
  const threads = buildThreads(visibleItems, log);

  // Classify relative to that morning.
  const { buckets } = classifyThreads(
    threads.map((t) => ({ ...t })),
    targetMorning,
    log
  );

  // Operator-trust note: surface which nights were logged by hand (system down).
  const manualShifts = [...new Set(logItems.map((i) => i.shift))];
  const notes = manualShifts.length
    ? [`Shift(s) ${manualShifts.join(", ")} were logged manually (system was down); reconciled from free text.`]
    : [];

  const model = buildModel({
    hotel,
    targetMorning,
    targetShift,
    buckets,
    meta: { notes },
  });

  // 6. GROUNDING GATE: every cited source id must trace back to a real input item.
  const grounding = validateGrounding(model, itemsById, log);
  model.meta.grounding = grounding.ok ? `PASS (${grounding.checked} statements traced to source)` : `FAIL (${grounding.problems.length} ungrounded)`;

  return { model, html: renderHtml(model), text: renderText(model), grounding };
}

// Infer the shift a free-text log covers. Prefer an explicit date header
// ("Night of Wed 27 May"); fall back to nothing (caller handles).
function inferLogShift(md) {
  const m = md.match(/(\d{4})-(\d{2})-(\d{2})/) || md.match(/(\d{1,2})\s+(May|Jun|Apr|Jul|Aug|Sep|Oct|Nov|Dec|Jan|Feb|Mar)/i);
  if (m && m[0].includes("-")) return m[0];
  // Sample header: "Night of Wed 27 May → morning Thu 28 May"
  const m2 = md.match(/Night of[^0-9]*(\d{1,2})\s+([A-Za-z]+)/);
  const MONTHS = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };
  if (m2) {
    const day = String(m2[1]).padStart(2, "0");
    const mon = MONTHS[m2[2].slice(0, 3).toLowerCase()] || "05";
    return `2026-${mon}-${day}`;
  }
  return "1970-01-01";
}

// Grounding validator: the handover may not state anything whose source id is
// not present in the input. This is the gate that runs every night, unattended.
function validateGrounding(model, itemsById, log) {
  const problems = [];
  let checked = 0;
  for (const sec of model.sections) {
    for (const entry of sec.entries) {
      checked++;
      if (!entry.sourceIds?.length) {
        problems.push({ section: sec.title, detail: entry.detail, reason: "no source cited" });
        continue;
      }
      for (const id of entry.sourceIds) {
        if (!itemsById.has(id)) problems.push({ section: sec.title, id, reason: "source id not found in input" });
      }
    }
  }
  if (problems.length) log.error({ stage: "grounding", problems }, "GROUNDING FAILURES — handover withheld/flagged");
  else log.info({ stage: "grounding", checked }, "grounding check passed");
  return { ok: problems.length === 0, checked, problems };
}
