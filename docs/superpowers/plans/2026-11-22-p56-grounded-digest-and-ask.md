# P56 Grounded Digest and Ask Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Digest and Ask keep `PREFER_ON_DEVICE`, but the model only picks numbered log lines (JSON) and the app writes every sentence from event data; a bad pick is retried once in the cloud.

**Architecture:** `compactLog` numbers its lines and returns them as data. A new `pick.ts` holds the pick schema, `parsePick` and the renderers. A new `answer.ts` runs prompt → assistant → parse → (cloud retry) → render. `DigestCard` and `tools/texteval` both call `answer.ts`, so the eval grades exactly what the card shows.

**Tech Stack:** TypeScript, React, Vitest, Firebase JS SDK (`firebase/ai`), Chrome built-in AI (Nano).

**Spec:** `docs/superpowers/specs/2026-11-22-p56-grounded-digest-and-ask-design.md`

## Global Constraints

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P56` first.
- The model never writes a count, room, time or status into an answer; the app does.
- A retried answer is labelled "cloud" (`source: "cloud"`).
- No quota call after 2026-11-24T07:59:00Z; no eval traffic on `hearthguard-2026`. Do not edit `tools/harness/**`.
- Eval cases (`tools/texteval/cases/*.json`) are not edited to fit the new wording.
- Privacy note text, exactly: "Uses event text only, never camera frames. Without on-device AI, or if its answer can't be read, the text is sent to Gemini in the cloud."
- Fallback (owner): if Nano scores < 21/23 per repeat by Mon 2026-11-23 ~20:00 PT, switch digest+Ask to `ONLY_IN_CLOUD` with the P48 prose prompts (Task 6).

## Review Focus

1. Nano returns line numbers as strings, 0-based, or out of range → bad pick → one cloud retry, labelled cloud (Task 2 `parsePick` tests, Task 3 `answer` test).
2. A trimmed log (`budget`) → only shown lines are pickable; an omitted line number is a bad pick (Task 1 test, Task 2 test).
3. The cloud retry also fails or throws → the card shows its error with Retry, never a blank or a made-up answer (Task 3 test, Task 4 existing "shows error and retry").
4. Digest of a window with only false alarms → a fixed honest sentence without a model call to describe "real" events (Task 2 test).
5. More than 3 picked lines → keep the first 3 (lenient), not a bad pick (Task 2 test).

---

### Task 1: Numbered log lines as data

**Files:**
- Modify: `web/src/inference/text/compact.ts`
- Test: `web/src/inference/text/compact.test.ts`

**Interfaces:**
- Produces: `type LogLine = { n: number; ruleName: string; room: string; severity: Severity; statusWords: string; count: number; firstAt: number; lastAt: number; falseAlarm: boolean; dismissed: boolean }`; `CompactLog` gains `lines: LogLine[]` (shown lines only, in shown order, `n` from 1) and `header: { total: number; real: number; falseAlarms: number; unacked: number; escalated: number }`. Shown text lines start with `[n] `.

- [ ] **Step 1:** Tests in `compact.test.ts`: `"numbers shown lines and returns them as data"` — for `demoEvents(NOW)`, every shown event line in `log.text` matches `/^\[\d+\] /`, `log.lines.map(l => l.n)` is `[1..k]`, and a grouped line has `count > 1` and `firstAt < lastAt`; `"a trimmed log only lists shown lines"` — with a small `budget`, `log.lines.length` equals the number of `[n]` lines in the text and `log.omitted > 0`; `"header counts"` — `log.header` equals the tallies already printed in the header text.
- [ ] **Step 2:** Run `npx --prefix web vitest run src/inference/text/compact.test.ts` → the new tests FAIL.
- [ ] **Step 3:** Implement: keep `Line`'s data (build `LogLine` fields while grouping), number after trimming, prefix `[n] ` in `render`. Existing compact tests that assert exact line text are updated for the prefix only.
- [ ] **Step 4:** Run the same command → PASS. Run `npx --prefix web vitest run src/inference/text src/ui/hub/digest` → PASS (fix prefix-only expectations).
- [ ] **Step 5:** Commit `feat(P56): number compact log lines and return them as data`.

### Task 2: Pick schema, parser and renderers

**Files:**
- Create: `web/src/inference/text/pick.ts`
- Test: `web/src/inference/text/pick.test.ts`

**Interfaces:**
- Consumes: `CompactLog`, `LogLine` (Task 1).
- Produces: `type Pick = { answer: "events" | "none" | "unknown"; lines: number[] }`; `PICK_JSON_SCHEMA` (Nano `responseConstraint`: `answer` enum, `lines` integer array); `pickCloudSchema(): ObjectSchema`; `parsePick(text: string, log: CompactLog): { ok: true; pick: Pick } | { ok: false; reason: string }`; `renderAsk(pick: Pick, log: CompactLog, opts: { now: number; timeZone?: string }): string`; `renderDigest(pick: Pick, log: CompactLog, opts: { now: number; timeZone?: string }): string`; `lineSentence(l: LogLine, opts): string`; `MAX_PICKED = 3`.

- [ ] **Step 1: Tests.**
  - `parsePick`: accepts `{"answer":"events","lines":[2,1]}`; accepts a fenced ```json block; rejects non-JSON, an unknown `answer`, a line `0`, a line `> log.lines.length`, a string `"2"`, duplicate numbers, and `events` with `[]`; `none`/`unknown` with lines → lines ignored (`[]`); `[1,2,3,4]` → `lines` `[1,2,3]`.
  - `lineSentence`: single event → `"Person fallen in the Hallway at 16:00: confirmed on device, acknowledged."`; group of 5 → contains `"5 times"`, `"Kitchen"`, `"06:20–17:20"`; an owner-marked false alarm → contains `"not real"`; a cloud-dismissed one → contains `"false alarm avoided"`.
  - `renderAsk`: `none` → `"Nothing was detected for that in the last 24 hours."`; `unknown` → starts with `"I don't know."`; `events` → one sentence per picked line, ≤ 3 sentences, no markdown.
  - `renderDigest`: first sentence from `log.header` (e.g. `"8 events while you were out: 6 real, 2 false alarms avoided; 1 not acknowledged."`), then picked lines, ≤ 4 sentences total; header with `real === 0` and false alarms → one fixed sentence naming the false alarms count and nothing else from the model.
- [ ] **Step 2:** Run `npx --prefix web vitest run src/inference/text/pick.test.ts` → FAIL (module missing).
- [ ] **Step 3:** Implement `pick.ts`. Times with the same clock rule as `compact.ts` (export its `clockFormat` rather than copying it). Wording may vary from the tests' examples only where a test does not pin it.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P56): pick schema, parser and grounded renderers`.

### Task 3: Pick prompts, cloud retry and the answer entry points

**Files:**
- Modify: `web/src/inference/text/prompts.ts`, `web/src/inference/text/assistant.ts`, `web/src/inference/text/index.ts`
- Create: `web/src/inference/text/answer.ts`
- Test: `web/src/inference/text/prompts.test.ts`, `web/src/inference/text/assistant.test.ts`, `web/src/inference/text/answer.test.ts`

**Interfaces:**
- Consumes: Task 1, Task 2.
- Produces: `AskOptions` gains `forceCloud?: boolean` (that call uses `ONLY_IN_CLOUD`; its `source` is `"cloud"`); `digestPickPrompt(log, window: { from; now; timeZone? }): string`; `askPickPrompt(log, question, now, timeZone?): string`; `answerDigest(assistant: TextAssistant, log: CompactLog, window: { from: number; now: number; timeZone?: string }): Promise<TextAnswer>`; `answerAsk(assistant: TextAssistant, log: CompactLog, question: string, opts: { now: number; timeZone?: string }): Promise<TextAnswer>`. Both return the rendered text; on a retry, `source: "cloud"`, `latencyMs` and `usage` summed over both calls. Exported from `index.ts`. The prose `digestPrompt`/`askPrompt` stay (Task 6 fallback uses them).

- [ ] **Step 1: Tests.**
  - `prompts.test.ts`: both pick prompts contain the log text, `"line numbers"`, `"events"`, `"none"`, `"unknown"`, `"at most 3"`; the Ask one contains the trimmed question and P48's rule that no events in a room or window means `none`, while something no rule watches (a pet, a lock, the temperature) means `unknown`; neither mentions images.
  - `assistant.test.ts`: `forceCloud: true` builds the model with `InferenceMode.ONLY_IN_CLOUD` even when the assistant is `PREFER_ON_DEVICE`, and the answer's `source` is `"cloud"`.
  - `answer.test.ts` (fake assistant): a good pick → rendered text, one call, `source` as returned; a bad pick (`"[2]"` not JSON object, or line 99) → a second call with `forceCloud: true` and the same prompt, its rendered text, `source: "cloud"`, latency summed; two bad picks → rejects with an `Error` whose message says the answer couldn't be read; the first call throwing → rejects (no retry; the card's Retry handles it).
- [ ] **Step 2:** Run `npx --prefix web vitest run src/inference/text` → new tests FAIL.
- [ ] **Step 3:** Implement. Calls pass `{ json: { device: PICK_JSON_SCHEMA, cloud: pickCloudSchema() } }`.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(P56): pick prompts, cloud retry, answerDigest and answerAsk`.

### Task 4: DigestCard uses the grounded answers

**Files:**
- Modify: `web/src/ui/hub/digest/DigestCard.tsx`, `web/src/ui/hub/digest/DigestCard.test.tsx`
- Delete: `web/src/inference/text/tidy.ts`, `web/src/inference/text/tidy.test.ts` (and its `index.ts` export), once Task 5 also stops using it.

**Interfaces:**
- Consumes: `answerDigest`, `answerAsk` (Task 3).

- [ ] **Step 1: Tests.** Update the fake assistant answers to pick JSON (`'{"answer":"events","lines":[1]}'`). New/changed tests: `"renders the digest from the picked lines"` (text contains the header sentence and line 1's room); `"a bad pick is retried in the cloud and labelled Cloud"` (first answer `"garbage"`, second a good pick → `Cloud · Gemini`, `ask` called twice, second with `forceCloud: true`); `"privacy note"` equals the exact Global Constraints text. Drop the P48 greeting test (no prose any more).
- [ ] **Step 2:** Run `npx --prefix web vitest run src/ui/hub/digest` → FAIL.
- [ ] **Step 3:** `useRun` takes a `() => Promise<TextAnswer>` job instead of a prompt; the digest job is `answerDigest(assistant, log, { from: since, now: t })`, Ask's re-fetches events then `answerAsk(...)`. Set `PRIVACY_NOTE`.
- [ ] **Step 4:** Same command → PASS; then `npm --prefix web test` → PASS.
- [ ] **Step 5:** Commit `feat(P56): digest card shows grounded answers`.

### Task 5: texteval grades the app's path

**Files:**
- Modify: `tools/texteval/src/run.ts`, `tools/texteval/src/run.test.ts`, `tools/texteval/README.md`

**Interfaces:**
- Consumes: `answerDigest`, `answerAsk`, `CompactLog` (Tasks 1, 3).
- Produces: `CaseResult` gains `retried?: boolean` for logs cases (source was forced to cloud by a bad pick); the report's markdown shows the retry count per target.

- [ ] **Step 1: Tests.** `run.test.ts`: the logs case uses pick JSON from the fake assistant and grades the rendered text; a bad-then-good pick sets `retried: true`; the judge receives `log.text` (with line numbers). Remove the tidy test.
- [ ] **Step 2:** Run `npm --prefix web run test:texteval` → FAIL.
- [ ] **Step 3:** Logs suite calls `answerDigest`/`answerAsk` (wrapped in the existing `callWithRetry`/timeout) instead of `assistant.ask(prompt)`; rules suite unchanged. Delete tidy (Task 4's delete step). README: the logs suite grades `answer.ts` output.
- [ ] **Step 4:** `npm --prefix web run test:texteval` and `npm --prefix web test` → PASS; `npx --prefix web tsc -p web --noEmit` clean.
- [ ] **Step 5:** Commit `feat(P56): texteval grades the grounded digest and Ask`.

### Task 6: Measure on the quota, then keep or fall back

Driven through Chrome (owner profile, device `10889163…`), page in quota mode with `TEXTEVAL_ENV_DIR=<main checkout>/web`, before 2026-11-24T07:59Z.

- [ ] **Step 1:** Run logs suite: nano ×2 and `gemini-3.5-flash-lite` ×1, judge on. Save via the page's `saveToRepo` as `tools/texteval/results/2026-11-22-p56-grounded-logs.json`.
- [ ] **Step 2:** If Nano ≥ 21/23 in each repeat: keep. For clear-cause misses (a prompt or a renderer wording), add a failing unit test, fix, re-run, save `-after`. Stop iterating by Mon ~20:00 PT.
- [ ] **Step 3 (only if still < 21/23 at the cut-off):** fall back: `answerDigest`/`answerAsk` call the prose `digestPrompt`/`askPrompt` with `forceCloud: true` and P48's `tidyAnswer` (restore from git), privacy note "Uses event text only, never camera frames. The text is sent to Gemini in the cloud."; update tests; re-run logs on `gemini-3.5-flash-lite`; record both scores.
- [ ] **Step 4:** `npm --prefix web test`, `npm --prefix web run test:texteval` → PASS; commit `fix(P56): …` / `docs(P56): eval results`.
