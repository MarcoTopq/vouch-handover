import dotenv from "dotenv";
dotenv.config();

export const config = {
  port: Number(process.env.PORT) || 3000,
  // The LLM is OPTIONAL. The deterministic core runs without a key.
  // A key is only needed to (a) extract unseen free-text logs and (b) polish prose.
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || null,
  model: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-6",
  // POLISH=true lets the model rewrite the deterministic handover for readability.
  // Off by default so the default output is 100% deterministic and auditable.
  polish: process.env.POLISH === "true",
  logLevel: process.env.LOG_LEVEL || "info",
};
