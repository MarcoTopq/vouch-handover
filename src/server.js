import express from "express";
import { randomUUID } from "node:crypto";
import { config } from "./config.js";
import { makeLogger } from "./logger.js";
import { fromBody } from "./ingest.js";
import { generateHandover } from "./handover.js";

const app = express();
app.use(express.json({ limit: "2mb" }));

// Per-request logger so every handover is traceable end to end.
app.use((req, _res, next) => {
  req.requestId = randomUUID().slice(0, 8);
  req.log = makeLogger({ requestId: req.requestId, route: req.path });
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true, model: config.model, llm: Boolean(config.anthropicApiKey) }));

// GET /handover?date=2026-05-30&format=json|html  -> uses bundled sample data.
app.get("/handover", async (req, res) => {
  try {
    const date = req.query.date || null;
    const { model, html, text, grounding } = await generateHandover({ input: null, date, logger: req.log });
    return respond(req, res, { model, html, text, grounding });
  } catch (err) {
    req.log.error({ err: String(err) }, "handover failed");
    res.status(500).json({ error: String(err), requestId: req.requestId });
  }
});

// POST /handover  body: { hotel?, events?, nightLogs?, date? }
// Proves the service generalises to night-log text it has not seen.
app.post("/handover", async (req, res) => {
  try {
    const input = fromBody(req.body);
    const { model, html, text, grounding } = await generateHandover({ input, date: input.date, logger: req.log });
    return respond(req, res, { model, html, text, grounding });
  } catch (err) {
    req.log.error({ err: String(err) }, "handover failed");
    res.status(500).json({ error: String(err), requestId: req.requestId });
  }
});

function respond(req, res, { model, html, text, grounding }) {
  const fmt = req.query.format || (req.headers.accept?.includes("text/html") ? "html" : "json");
  if (fmt === "html") return res.type("html").send(html);
  if (fmt === "text") return res.type("text").send(text);
  return res.json({ requestId: req.requestId, grounding, handover: model });
}

app.listen(config.port, () => {
  makeLogger().info({ port: config.port, llm: Boolean(config.anthropicApiKey), polish: config.polish }, "vouch night-handover service up");
});
