import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";

let client = null;
function getClient() {
  if (!config.anthropicApiKey) return null;
  if (!client) client = new Anthropic({ apiKey: config.anthropicApiKey });
  return client;
}

export function llmAvailable() {
  return Boolean(config.anthropicApiKey);
}

// Single choke point for model calls. Returns the concatenated text output.
// Callers are responsible for parsing/validating; nothing the model says is
// trusted until it has been checked against the source data.
export async function complete({ system, user, maxTokens = 2000, logger }) {
  const c = getClient();
  if (!c) throw new Error("LLM_UNAVAILABLE: no ANTHROPIC_API_KEY configured");
  const t0 = Date.now();
  const res = await c.messages.create({
    model: config.model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
  });
  const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  logger?.info(
    { stage: "llm", model: config.model, ms: Date.now() - t0, inTok: res.usage?.input_tokens, outTok: res.usage?.output_tokens },
    "llm call complete"
  );
  return text;
}

// Strip code fences and parse JSON defensively.
export function parseJson(text) {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  return JSON.parse(cleaned);
}
