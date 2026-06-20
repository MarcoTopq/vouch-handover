import { makeLogger } from "./logger.js";
import { generateHandover } from "./handover.js";

// Usage: node src/cli.js [YYYY-MM-DD] [--json|--html]
const args = process.argv.slice(2);
const date = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) || null;
const mode = args.includes("--json") ? "json" : args.includes("--html") ? "html" : "text";

const logger = makeLogger({ entry: "cli" });
const { model, text, html, grounding } = await generateHandover({ input: null, date, logger });

if (mode === "json") console.log(JSON.stringify(model, null, 2));
else if (mode === "html") console.log(html);
else console.log("\n" + text);

if (!grounding.ok) {
  console.error("\n[grounding] FAILED:", JSON.stringify(grounding.problems, null, 2));
  process.exit(1);
}
