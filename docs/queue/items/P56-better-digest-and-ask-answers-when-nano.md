# P56 — Better digest and Ask answers when Nano runs them

Status lives in the index (`../README.md`), not here.

## Why

P48's eval: on Gemini Nano the away digest and Ask-your-home pass only 25 of 46 graded cases (answers too long, invented dates or absence windows, "I don't know" skipped), while the cloud fallback (`gemini-3.5-flash-lite`) passes 23 of 23. With `PREFER_ON_DEVICE`, a judge whose Chrome has Nano sees the weaker answers, and prompt changes did not fix them.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.3 (text assistants with `PREFER_ON_DEVICE`)
- `docs/queue/items/P48-text-assistants-eval-digest-ask-rule-wri.md` (Log 2026-11-22: scores, Nano known limits)
- `tools/texteval/README.md`, `tools/texteval/results/2026-11-22-after-ask-fix-logs.json`, `tools/texteval/src/grade.ts` (`checkLog`)
- `web/src/inference/text/assistant.ts`, `web/src/inference/text/tidy.ts`, `web/src/ui/hub/digest/DigestCard.tsx`

## Decided

- Owner, 2026-11-22: queue it (from P48).
- Measure with `tools/texteval` on the quota project, free only until Mon 2026-11-23 23:59 PT; nothing runs on it after that. No eval traffic on `hearthguard-2026`.
- The answer keeps its "On-device / Cloud" label, so the owner always sees where it ran.
- The rule writer is out of scope (Nano passes 89/96 there).

## Open question

Which fix: check Nano's digest/Ask answer with fixed checks the app can run (length, markdown, greeting) and retry in the cloud when it fails; use the cloud for the digest only and keep Nano for Ask; or a shorter, stricter Nano-only prompt? What does each cost in latency and cloud calls, and what does the privacy note need to say?

## Done when

- The chosen change is merged with unit tests, and `npm --prefix web test` passes.
- A `tools/texteval` digest/Ask run, through the app's chosen path, scores at least 21/23 per repeat (Nano present), with results committed and scores in this Log and the knowledge log.
- The privacy note in `DigestCard` still matches what is sent to the cloud.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend, from P48's eval (Nano digest/Ask 25/46 vs cloud 23/23).
- 2026-11-22: **done.** Spec `docs/superpowers/specs/2026-11-22-p56-grounded-digest-and-ask-design.md` (owner chose "Nano picks, the app writes" with a cloud fallback if it missed 21/23), plan `docs/superpowers/plans/2026-11-22-p56-grounded-digest-and-ask.md`, executed inline with a fresh final review (opus).
  - **What changed:** digest and Ask keep `PREFER_ON_DEVICE`, but the model returns only a JSON pick `{answer: events|none|unknown, lines: [n], reply?: yes|no}` over numbered compact-log lines (`compact.ts` now returns `lines` and `header` as data). `pick.ts` validates the pick and writes every sentence from the event data; the digest's first sentence names every event type and false alarm from the exact tallies. `answer.ts` retries an unreadable pick once in the cloud (labelled Cloud). The yes/no lead is bounded by the data ("yes" needs a real picked event, "no" needs all picked lines to be false alarms). A window with no real events is written from the log with no model call ("On-device · from the log"). The hybrid strip counts one answer per shown answer. `tidy.ts` removed. Privacy note: "Uses event text only, never camera frames. Without on-device AI, or if its answer can't be read, the text is sent to Gemini in the cloud." `tools/texteval` grades the same `answerDigest`/`answerAsk` the card calls and counts cloud retries.
  - **Scores** (digest/Ask suite, 23 cases, judge `gemini-3.8-flash`; results in `tools/texteval/results/2026-11-22-p56-grounded-logs*.json`):

    | run | Nano (×2, per repeat) | gemini-3.5-flash-lite |
    |---|---|---|
    | P48 prose prompts (baseline) | 25/46 | 23/23 |
    | grounded, first run | 39/46 | 20/23 |
    | + types/false alarms named, sharper none/unknown | 21, 22 of 23 | 23/23 |
    | **final code (after the review fixes)** | **22, 23 of 23** (1 cloud retry in 46) | **23/23** |

    Final: Nano p50 1.1 s / p90 1.4 s; flash-lite p50 0.75 s, $0.00018 per answer. No wrong facts in any run after the change; the one remaining miss (a12, a lock question) answers with a true event line instead of "I don't know".
  - Tests: `npm --prefix web test` 124 files, 1403 passed + 1 expected fail; `npm --prefix web run test:texteval` 62 passed; `tsc -p web` clean.
  - **Rulings** (from the ledger): pick gained an optional `reply` (three eval cases expect "yes"; cases not edited); "one false alarm avoided" for a single dismissed alarm; "at the" for door/porch/gate rooms; a model "yes" over a real line whose status contradicts the question (e.g. "Was the fall acknowledged?") stays possible, the facts after it are right; "log" answers wear the on-device badge.
  - **Deferred minors** (final review): a trimmed log (over 6000 tokens) could say "Nothing was detected" for an omitted type; owner-marked false alarms called "avoided" and nested brackets in the false-alarm list, which also still says "in the Front door"; an invalid 4th+ line forces a retry; an empty-log Ask still calls the model; texteval's 429 retry re-runs the whole flow.
  - Session: `claude --resume c7cd4544-0c61-4b76-a1f1-889a08fd8c56`.
