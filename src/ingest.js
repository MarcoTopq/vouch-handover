import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, "..", "data");

// Input arrives as DATA, never a file we hand-edit. The service either receives
// { events, nightLogs } in the request body, or falls back to the bundled
// sample so it is trivially demoable. Both paths run the same pipeline.
export async function loadSample() {
  const [eventsRaw, nightLogs] = await Promise.all([
    readFile(join(DATA_DIR, "events.json"), "utf8"),
    readFile(join(DATA_DIR, "night-logs.md"), "utf8"),
  ]);
  const parsed = JSON.parse(eventsRaw);
  return {
    hotel: parsed.hotel,
    events: parsed.events,
    nightLogs,
  };
}

// Cached extraction of the bundled night-log (see extractLog.js). Lets the demo
// run fully offline without an API key while still exercising the real pipeline.
export async function loadCachedExtraction() {
  try {
    const raw = await readFile(join(DATA_DIR, "night-logs.extracted.json"), "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

// Normalise a request body into the shape the pipeline expects.
export function fromBody(body = {}) {
  return {
    hotel: body.hotel || null,
    events: Array.isArray(body.events) ? body.events : null,
    nightLogs: typeof body.nightLogs === "string" ? body.nightLogs : null,
    date: body.date || null,
  };
}
