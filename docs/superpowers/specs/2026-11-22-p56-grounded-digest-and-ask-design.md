# P56 — Better digest and Ask answers when Nano runs them: design

Item: `docs/queue/items/P56-better-digest-and-ask-answers-when-nano.md`. Date: 2026-11-22.

## Session rules

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P56` first, which closes the item and then finishes the branch.

## Intent

The owner's first goal is winning the hackathon. The top judging criterion (and the tie-breaker) is "how effectively does it use Firebase AI Logic hybrid inference". The digest, Ask-your-home and the rule writer are the app's only uses of the SDK's own hybrid mode (`PREFER_ON_DEVICE`); everything else picks on-device or cloud explicitly. P48 measured Nano's digest/Ask at 25/46: fluent answers that put a fall in the wrong room, call an open event acknowledged, or report a false alarm as real. A judge with Nano in Chrome sees those.

The fix keeps the hybrid mode and makes those errors impossible: **Nano picks, the app writes.** Nano returns which log lines answer the question (or matter most), never prose; the app writes each sentence from the event data, so counts, rooms, times and statuses are always right. Pitch line for the video and README: *the on-device model never states a fact, it points at the record.*

## Goals

- Digest and Ask keep `PREFER_ON_DEVICE` and show where they ran.
- With Nano present, the `tools/texteval` digest/Ask suite scores **≥ 21/23 per repeat** through the app's own path.
- Answers read as plain, natural English (Design is a judging criterion).

## Non-goals

- The rule writer (P48: 89/96 on Nano).
- Visual/audio checks, the router, `tools/harness`.
- New UI beyond the answer text and the privacy note.

## Anti-goals

- The model writing any count, room, time or status into the answer.
- An answer that silently falls back to the cloud without the "Cloud" label.
- Eval traffic on `hearthguard-2026`, or quota calls after 2026-11-24T07:59:00Z (Mon 23:59 PT).

## Constraints

- Firebase AI Logic only; Nano takes single-turn text with a JSON `responseConstraint` (as the rule writer does today).
- The judged app runs on `hearthguard-2026`; hosting deploys only with the owner's OK.
- The quota project is free until Mon 2026-11-23 23:59 PT; the measurement must finish before that.

## Approaches

1. **Cloud for digest and Ask** (`ONLY_IN_CLOUD`, today's prose prompts). Measured 23/23 and fast, but removes the SDK hybrid mode from two of its three uses. *Kept as the fallback (below).*
2. **Nano picks, the app writes (chosen, owner 2026-11-22).** Keeps `PREFER_ON_DEVICE`; facts come from data. Bigger and not yet measured.
3. *Nano prose + app checks + cloud retry*: rejected; catches only the 8 over-long answers, not the 7 factual errors (estimated ~72%).

**Fallback (owner, 2026-11-22):** if approach 2 does not reach 21/23 per repeat on Nano by **Mon 2026-11-23 evening (about 20:00 PT)**, switch digest and Ask to approach 1, keep approach 2's work in the branch history, and record both scores.

## Design

### Numbered log lines

`compactLog` already groups events into lines (one event, or `×N` repeats of the same rule, room and status). It gains:
- a number on each shown line: `[3] 16:00 · Hallway · Person fallen (critical) · confirmed on device, acknowledged`;
- `lines: LogLine[]` on `CompactLog`, one per shown line, in shown order: `{ n, ruleName, room, severity, statusWords, count, firstAt, lastAt, falseAlarm }`, so the app can render a picked line without re-deriving it.

False alarms stay in the list as lines (as today), with `falseAlarm: true`. The header (exact tallies) is unchanged.

### What Nano returns

One JSON schema for both assistants, given to Nano as `responseConstraint` and to the cloud as `responseSchema` (the SDK uses whichever runs):

```jsonc
{ "answer": "events" | "none" | "unknown", "lines": [3, 1] }
```

- **Ask:** `events` with the line numbers that answer the question (at most 3, most relevant first); `none` when the question asks whether something happened and no line matches (P48's "nothing was detected" rule); `unknown` when the log cannot answer it (nothing it covers, e.g. a lock or the temperature).
- **Digest:** `events` with up to 3 lines, most serious first (critical, then not acknowledged, then the rest); `none` only for a log with no real events.

Prompts (`digestPrompt`, `askPrompt` become `digestPickPrompt`, `askPickPrompt`, or are rewritten in place) explain the line numbers, the three answers and the limits. They keep the "counts at the top are exact" sentence.

### What the app writes (pure, unit-tested `renderAnswer`)

- A picked line → one sentence: `"<Rule> in the <Room> at <time>: <status words>."`; a group → `"<Rule>, <N> times in the <Room>, <first>–<last>: <status words>."`. A false-alarm line ends with "so not real" (or says "dismissed by the cloud check, false alarm avoided"). Times use the same clock format as the log.
- **Ask:** `events` → the picked lines' sentences (≤ 3). `none` → "Nothing was detected for that in the last 24 hours." `unknown` → "I don't know. The log covers the last 24 hours and has nothing about that."
- **Digest:** a totals sentence from the header data ("8 events while you were out: 6 real, 2 false alarms avoided; 1 not acknowledged."), then the picked lines' sentences, at most 4 sentences in all. A window with only false alarms or no events gets a fixed sentence. The empty-window case is unchanged (no model call).
- Wording is the builder's, checked against the eval's mention groups without changing the cases, and read aloud once for naturalness.

### Validation and fallback

`parsePick(text, lineCount)` accepts only valid JSON matching the schema, with every line number shown in the log, no duplicates, and `events` with at least one line. Anything else is a **bad pick**: the same prompt is sent once more in the cloud (`ONLY_IN_CLOUD`, same schema), and that answer is labelled "Cloud". A second bad pick shows "Couldn't get an answer" with Retry, as an SDK error does today.

### Where the code goes

- `web/src/inference/text/`: `compact.ts` (numbers and `lines`), prompts, a new `pick.ts` (schema, `parsePick`, `renderAnswer`), and one entry point per feature, e.g. `answerDigest(assistant, log, window)` and `answerAsk(assistant, log, question, now)`, returning a `TextAnswer` with the rendered text. `createTextAssistant` gains a way to force one cloud call for the retry.
- `web/src/ui/hub/digest/DigestCard.tsx` calls those entry points instead of building prose prompts. `tidyAnswer` is no longer needed for these answers (delete it if nothing else uses it).
- **Privacy note:** "Uses event text only, never camera frames. Without on-device AI, or if its answer can't be read, the text is sent to Gemini in the cloud."

### Measuring

- `tools/texteval`'s logs suite calls the same entry points, so it grades exactly what the card shows. The fixed checks and the judge are unchanged; the cases are not edited to fit the new wording. A case whose expected words cannot fit any honest rendering is reported, not changed.
- Run on the quota: Nano ×2 plus `gemini-3.5-flash-lite`, logs suite. Results go in `tools/texteval/results/2026-11-2x-p56-*.json`. The cloud-retry rate is reported alongside.

## Left to the builder

- Exact sentence wording, and whether the prompts are renamed or rewritten in place.
- How the forced cloud retry is exposed on the assistant.
- Whether `LogLine` carries timestamps or pre-formatted times.

## Done when

As in the item: the change is merged with unit tests and `npm --prefix web test` passes; a `tools/texteval` digest/Ask run through the app's path scores ≥ 21/23 per repeat with Nano present (or, under the fallback, approach 1's score with approach 2's recorded), with results committed and scores in the P56 Log and the knowledge log; the `DigestCard` privacy note matches what is sent.
