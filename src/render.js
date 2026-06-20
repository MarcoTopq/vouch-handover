import { FLAG } from "./schema.js";

const FLAG_LABEL = {
  [FLAG.CONTRADICTION]: "CONTRADICTION — sources disagree",
  [FLAG.INCOMPLETE]: "incomplete entry",
  [FLAG.EMBEDDED_INSTRUCTION]: "contains instructions — NOT executed",
  [FLAG.GOVERNANCE_GAP]: "no approval/evidence on record",
  [FLAG.DEADLINE]: "deadline",
  [FLAG.CHECKOUT_IMMINENT]: "checkout imminent",
  [FLAG.URGENT]: "urgent",
  [FLAG.STALE]: "no update since last seen",
  [FLAG.TRANSLATED]: "translated",
  [FLAG.TIME_APPROX]: "time approximate",
};

// Deterministic one-line summary for a thread, taken straight from its latest
// member. We do not paraphrase facts the source did not state.
function lineFor(th) {
  const latest = th.members.at(-1);
  let detail = latest.text;
  const trail = th.members
    .filter((m, i) => i === 0 || m.state !== th.members[i - 1].state)
    .map((m) => `${m.shift}:${m.state}`)
    .join(" \u2192 ");
  return { detail, trail };
}

// The handover MODEL is the single source of truth that gets validated for
// grounding before anything is shown. Every entry lists the source ids it rests on.
export function buildModel({ hotel, targetMorning, targetShift, buckets, meta }) {
  const section = (title, list, note) => ({
    title,
    note: note || null,
    entries: list.map((th) => {
      const { detail, trail } = lineFor(th);
      return {
        room: th.room,
        category: th.category,
        state: th.state,
        newTonight: th.newTonight,
        detail,
        history: trail,
        flags: th.flags.filter((f) => FLAG_LABEL[f]).map((f) => FLAG_LABEL[f]),
        sources: th.members.map((m) => m.source.ref + (m.source.span ? ` ("${truncate(m.source.span)}")` : "")),
        sourceIds: th.members.map((m) => m.id),
      };
    }),
  });

  return {
    hotel,
    targetMorning,
    targetShift,
    generatedAt: new Date().toISOString(),
    meta,
    sections: [
      section("🔥 ON FIRE — handle first", buckets.onFire),
      section("⚖️ NEEDS A DECISION", buckets.pending),
      section("⏳ STILL OPEN (carried over)", buckets.stillOpen),
      section("✅ RESOLVED OVERNIGHT", buckets.newlyResolved, buckets.newlyResolved.length ? null : "Nothing carried over was closed on this shift."),
      section("🚩 FLAGGED FOR REVIEW (instructions in guest/staff input — not acted on)", buckets.flaggedReview),
      section("ℹ️ FYI / MONITOR", buckets.fyi),
    ],
  };
}

function truncate(s, n = 80) {
  s = String(s).replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
}

export function renderText(model) {
  const lines = [];
  lines.push(`NIGHT-SHIFT HANDOVER — ${model.hotel?.name || model.hotel?.id || "hotel"}`);
  lines.push(`Morning of ${model.targetMorning} (shift of ${model.targetShift} → ${model.targetMorning})`);
  if (model.meta?.notes?.length) lines.push(`Note: ${model.meta.notes.join(" ")}`);
  lines.push("");
  for (const sec of model.sections) {
    if (!sec.entries.length && !sec.note) continue;
    lines.push(sec.title);
    if (sec.note) lines.push(`  (${sec.note})`);
    for (const e of sec.entries) {
      const room = e.room ? `[${e.room}] ` : "";
      const flags = e.flags.length ? `  ⚑ ${e.flags.join("; ")}` : "";
      lines.push(`  • ${room}${e.detail}${flags}`);
      if (e.history) lines.push(`      thread: ${e.history}`);
      lines.push(`      sources: ${e.sourceIds.join(", ")}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function renderHtml(model) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const sections = model.sections
    .filter((s) => s.entries.length || s.note)
    .map((sec) => {
      const rows = sec.entries
        .map(
          (e) => `
        <li class="entry">
          <div class="line">${e.room ? `<span class="room">${esc(e.room)}</span>` : ""}<span class="detail">${esc(e.detail)}</span></div>
          ${e.flags.length ? `<div class="flags">${e.flags.map((f) => `<span class="flag">${esc(f)}</span>`).join("")}</div>` : ""}
          ${e.history ? `<div class="meta">thread: ${esc(e.history)}</div>` : ""}
          <div class="meta">sources: ${e.sourceIds.map((id) => `<code>${esc(id)}</code>`).join(" ")}</div>
        </li>`
        )
        .join("");
      return `<section><h2>${esc(sec.title)}</h2>${sec.note ? `<p class="note">${esc(sec.note)}</p>` : ""}<ul>${rows}</ul></section>`;
    })
    .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>Handover ${esc(model.targetMorning)}</title>
  <style>
    body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;color:#111}
    h1{font-size:1.3rem;margin:0} .sub{color:#666;margin:.2rem 0 1rem}
    section{margin:1.4rem 0} h2{font-size:1rem;border-bottom:2px solid #eee;padding-bottom:.3rem}
    ul{list-style:none;padding:0} .entry{padding:.6rem .8rem;border:1px solid #eee;border-radius:8px;margin:.5rem 0}
    .room{display:inline-block;background:#111;color:#fff;border-radius:4px;padding:0 .4rem;margin-right:.5rem;font-weight:600;font-size:.85rem}
    .flags{margin-top:.3rem} .flag{display:inline-block;background:#fff4e5;border:1px solid #f0c98a;color:#8a5a00;border-radius:4px;padding:0 .4rem;margin:.15rem .25rem 0 0;font-size:.78rem}
    .meta{color:#888;font-size:.78rem;margin-top:.3rem} code{background:#f4f4f4;border-radius:3px;padding:0 .25rem}
    .note{color:#777;font-style:italic;margin:.2rem 0}
  </style></head><body>
  <h1>Night-shift handover — ${esc(model.hotel?.name || model.hotel?.id || "hotel")}</h1>
  <div class="sub">Morning of <b>${esc(model.targetMorning)}</b> · shift ${esc(model.targetShift)} → ${esc(model.targetMorning)}${model.meta?.notes?.length ? ` · ${esc(model.meta.notes.join(" "))}` : ""}</div>
  ${sections}
  <div class="meta">generated ${esc(model.generatedAt)} · grounding: ${esc(model.meta?.grounding || "n/a")}</div>
  </body></html>`;
}
