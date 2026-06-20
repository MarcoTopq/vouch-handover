import pino from "pino";
import { config } from "./config.js";

// Structured logging is a deliverable: another builder (or an agent) must be able
// to answer "which hotel, which night, why" from the logs of a bad handover.
// Every pipeline stage logs with { hotel, targetDate, stage, ... } context.
const base = pino({
  level: config.logLevel,
  // pretty in dev if available; JSON in prod for machine parsing.
  transport:
    process.env.NODE_ENV === "production"
      ? undefined
      : { target: "pino-pretty", options: { colorize: true, translateTime: "SYS:HH:MM:ss" } },
});

export function makeLogger(context = {}) {
  return base.child(context);
}

export default base;
