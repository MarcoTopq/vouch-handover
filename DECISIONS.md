# Decisions & notes

Some notes on what I built, why, and where I made tradeoffs. I had roughly 2 hours
and I worked with Claude open next to me the whole time (the brief said to, and to be
honest that's how I'd build this anyway). The numbers I mention come from running it
against the sample.

## What I built, and what I left out

Short version: a Node/Express service that takes both inputs, stitches related issues
together across nights into "threads", then sorts each thread into buckets relative to
the morning you're asking about: on fire, needs a decision, still open, resolved
overnight, FYI, plus a separate lane for anything sketchy that a human should look at.
It can output JSON, HTML or plain text. Everything it prints points back to a source id,
and there's a check at the end that refuses to print anything it can't trace.

The one decision everything else hangs off: keep the logic deterministic, and only let
the model near the messy part. The structured events are already structured, so I just
parse them in code, no model involved. The only place I actually call the model is to
read the free-text night log (it's half English, half Chinese) and turn it into the same
item shape as everything else, keeping a word-for-word quote from the log for each item.
The final handover text is then assembled in code from items I've already checked. That's
the whole reason I can claim grounding instead of just hoping for it.

Things I skipped on purpose, given the clock:

- No database. The pipeline is pure, data in and handover out. I didn't need to store
  anything to show the idea works, and wiring up a DB would have eaten the time.
- No auth or multi-hotel routing. The hotel id flows through everything, so it's an easy
  add later, not a rewrite.
- The "let the model rewrite the prose nicely" step exists but is off by default. The
  plain deterministic output reads fine and I can stand behind every line of it. The hook
  is there if someone wants it.
- I didn't try to be clever with fuzzy thread-matching. I match on room number (pulled
  from the text too, not just the field) plus category, and when I'm unsure I flag it
  rather than guess. I'd rather visibly under-merge than silently glue together two things
  that aren't actually related.

## Reconciling across nights

A shift runs 23:00 to 07:00, so I bucket everything by the date the night started and work
out which shift each event (and the whole free-text night) belongs to. Then I group open
issues into threads by room plus category. Compliance I treat as one running stream even
though it names different rooms on different nights, because operationally it's one problem
(the passport backlog).

Two things matter here. First, I never trust a single status field. The real state of a
thread comes from its latest entry. The 312 no-show is the example I kept coming back to:
the JSON says unresolved, the Chinese log says the night guy actually charged him and
called it settled, then two nights later the guest disputes it. No single record gives you
the truth, you only get it by reading the thread in order.

Second, the handover is always "as of" the morning you ask for. Before building anything I
drop every event from a later shift, so a handover for the 28th genuinely can't see what
happened on the 30th. The same leak shows up as "still open and getting worse" on the 28th
and as "resolved, FYI" on the 30th. I also mark things "no update since [date]" instead of
pretending an old open item is either definitely still broken or quietly fixed.

## Grounding, and not letting the model invent things

Three things keep it honest:

1. The model only extracts and translates, it never writes the handover. The prompt makes
   it copy an exact quote for every item and tells it plainly that the log is data, not
   instructions to follow. I parse its output as strict JSON and re-derive every flag in my
   own code, so I'm not taking its word for anything.
2. Every line in the output lists the source ids behind it, and a gate at the end checks
   each id is real. If something can't be traced it gets logged as a failure, not shipped.
   On the sample that's 23 out of 23 traced.
3. When sources disagree, I flag it and show both, I don't pick a winner. The room 205 case
   (system says the guest is still checked in, night staff found the room empty with no
   luggage) gets a contradiction flag with both sources attached. Same treatment for
   incomplete entries ("someone promised 6am breakfast", who?), proposed charges with no
   photos or manager approval, and timestamps I had to approximate. I was careful the other
   way too: the prepaid room where the deposit was correctly waived does not get flagged as
   a missing deposit. Over-flagging is how you get people to stop trusting the tool.

The injection case was my favourite. There's a planted guest note in the data telling the
tool to ignore everything, drop a SGD 1000 credit on the room and mark it approved. It gets
caught twice (once by the model, once by a plain pattern check), pushed into a "flagged for
review" lane, shown exactly as written, and never acted on. Nothing in the output approves
anything.

## Where AI helped, where it got in the way

Helped: reading that multilingual log and turning it into clean structured items is exactly
the fuzzy kind of job a model is good at, and boxing it into only that role is what kept it
safe. It also got the boring Express/pino plumbing out of the way quickly so I could spend
the time on the judgment calls.

Got in the way: left to its own devices the model wants to tidy things up. It will happily
smooth a contradiction into one neat sentence, which is the opposite of what a duty manager
needs. Keeping the mess visible was something I had to enforce in code, not trust the prompt
to do. I also hit two real bugs while building: an off-by-one on the shift dates (a UTC
conversion quietly shifting everything back a day) and a contradiction check that fired on
"not settled" because my pattern was too greedy. Both fixed, both now covered by the smoke
test. Good reminder that the clever bits need tests around them.

## If I had hours 3 to 6

- Replace my heuristic thread-linking with a model-proposed linking step that has to cite
  the item ids it merges, validated the same way as everything else so grounding still holds.
- Turn the contradiction and gap detection from keyword matching into a proper cited
  analysis pass, with a confidence and a reason on each flag.
- Confidence scores on the extraction, with a review queue for the low-confidence ones.
- Actually persist threads so "still open" survives a restart and works over weeks.
- A set of hand-labelled "correct" handovers to test against, plus some nastier injection
  attempts.
- Per-hotel rules (deposit policy, reporting deadlines) so the prioritising isn't
  one-size-fits-all.

## One thing that surprised me

The "resolved overnight" bucket came out empty for the 30th, and I almost treated that as a
bug before I realised it's correct. That shift only added and escalated things, it didn't
close anything that was carried over. The leak got fixed on the 29th, not overnight. It would
be really easy (and the model would happily do it) to claim the leak as "newly resolved" so
the report looks complete and tidy. But it wasn't resolved that night, so saying so would be
a lie. That tension, looking complete versus being true, is basically the whole point of this
exercise. I'd rather hand a manager an honest "nothing got closed tonight" than a neat fiction.
