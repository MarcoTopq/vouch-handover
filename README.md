# Vouch Night-Shift Handover

Generates an **action-first** night-shift handover for a hotel morning manager from
two messy inputs — structured front-desk events (`events.json`) and free-text relief
logs (`night-logs.md`, possibly multilingual) — and reconciles issues **across nights**
so the manager knows within 60 seconds what's on fire, what's pending, and what's FYI.

Design in one line: **a deterministic spine with the LLM only at the edges**, and a
grounding gate that refuses to state anything that can't be traced to a source item.

## Run locally

```bash
npm install
npm test                      # 7 smoke checks (offline, no API key needed)
npm start                     # serves on :3000
node src/cli.js 2026-05-30    # print a handover to the terminal
```

The deterministic core runs **without any API key** (the bundled sample ships with a
cached extraction of the free-text log). A key is only needed to process *unseen*
free-text logs and to optionally polish prose:

```bash
cp .env.example .env          # then add ANTHROPIC_API_KEY for live free-text extraction
```

## Endpoints

```bash
# Latest morning, human-readable HTML (open in a browser)
curl "http://localhost:3000/handover?format=html"

# A specific morning, as JSON
curl "http://localhost:3000/handover?date=2026-05-30&format=json"

# Plain text
curl "http://localhost:3000/handover?date=2026-05-30&format=text"

# Generalises to data it has never seen — pass your own events/log:
curl -X POST http://localhost:3000/handover \
  -H 'content-type: application/json' \
  -d '{"hotel":{"id":"demo"},"events":[...],"nightLogs":"...","date":"2026-06-02"}'
```

`date` defaults to the morning after the latest shift in the data. Output is `json`
unless `format=html|text` (or an HTML `Accept` header) is given.

## How it works

```
ingest ──► normalize (events, deterministic) ──┐
        └► extractLog (free text → items via LLM, cached for sample) ──┤
                                                                       ▼
                              as-of-morning window  ──►  threads (reconcile)
                                                                       ▼
                              classify (relative to target morning)  ──► render
                                                                       ▼
                                         GROUNDING GATE (every line traces to a source id)
```

See `DECISIONS.md` for the reasoning, tradeoffs, and what was deliberately skipped.

## Deploy

Any Node host. Example (Render): connect the repo, `npm install` / `npm start`,
set `ANTHROPIC_API_KEY` (optional) and `NODE_ENV=production`. Then:

```bash
curl "https://<your-deploy-url>/handover?date=2026-05-30&format=html"
```
